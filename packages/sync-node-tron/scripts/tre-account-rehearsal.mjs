// SyncAccount rehearsal on a local TRE's real TVM. Deploys Permit2 (EVM build), a USDT-like token
// (`transfer` returns false), a SyncEngineV3 node through SyncNodeFactory, and SyncAccountFactory, then:
//   [2] createAndExecute: one transaction deploys the account (TIP-26 CREATE2) and runs approve(Permit2, max)
//       + Permit2.approve(token, node, …) with staticcall post-checks; a broadcast with a wrong check is FAILED
//       on chain and leaves no account and no approval
//   [3] V3 pullWithAllowance from the account by ops
//   [4] relayed raw P-256 + K1 TRON-message signatures (weighted 1 + 1)
//   [5] WebAuthn origin policy set by the account itself (self-call), then a relayed passkey assertion (software
//       P-256 authenticator, UP|UV, low-s); no policy, another origin / RP ID, cross-origin and raw P-256 by the
//       passkey are refused
//   [6] counterfactual passkey account, origin policy inside its CREATE2 initcode, created and executed by a relayer
//       in one transaction
//   [7] TRC-1271: Permit2 SignatureTransfer (syncWithPermit) authorized by the account's passkey
//   [8] signature verification energy per scheme (constant calls)
//   [9] external wallet A → SyncAccount S long-lived Permit2 allowance (uint256.max + uint160.max/uint48.max),
//       then S pulls via Permit2.transferFrom without a new A signature; revoke / replay / tamper refused
// Verification uses P256VERIFY (0x100) when the chain has ALLOW_TVM_OSAKA, else P256.verifySolidity. Every
// P-256 step is paired with the identical call authorized by K1 signatures (control). On a chain without
// Osaka the P-256 calls are measured by simulation and the K1 control is broadcast instead, because TRE 2.0
// records a per-opcode trace of every broadcast that a Solidity P-256 verification overflows. The report is
// saved per mode so both runs can be compared:
//   node scripts/tre-account-rehearsal.mjs [--host http://127.0.0.1:9091]   # Osaka TRE → report-native.json
//   node scripts/tre-account-rehearsal.mjs --host http://127.0.0.1:9092     # no Osaka → report-solidity.json
//   node scripts/tre-account-rehearsal.mjs --compare
// TRE accounts are throwaway; keys stay in memory and are never printed. Loopback, private chains only.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { generateKeyPairSync, sign as cryptoSign, webcrypto } from 'node:crypto';
import { p256 } from '@noble/curves/p256';
import { PUBLIC_CHAIN_IDS, assertLoopbackHost, chainIdFromGenesisBlockId, parseTreAccounts } from './tre-core.mjs';
import { MAX_UINT256, PERMIT_DEADLINE_SECONDS, TRC20_ABI, checkUserCallTx, nonceFromBytes, permitTransferTypedData, syncWithPermitCalldata } from './approve-core.mjs';
import {
  SCHEME_K1_TRON_MESSAGE,
  SCHEME_K1_TYPED,
  SCHEME_P256,
  SCHEME_WEBAUTHN,
  SIGNER_KIND_K1,
  SIGNER_KIND_P256,
  P256_N,
  encodeSignatures,
  encodeWebAuthnAuth,
  executeTypedData,
  hashExecute,
  hashMessage,
  k1SignerIdOf,
  p256LowS,
  p256SignerIdOf,
  predictAccountAddress,
  sortSignatures,
  tronSignedMessageDigest,
  webAuthnAuthenticatorData,
  webAuthnClientDataJSON,
  webAuthnPolicyInit,
  webAuthnSignedBytes,
  encodePolicyTuples,
} from './account-core.mjs';
import { WYCHEPROOF_P256, p256ProbeInitCode } from './tre-enable-osaka.mjs';
import { BUILD_DIR, IMPLEMENTATION_SLOT, createChain, loadArtifacts, root, toEvm } from './chain.mjs';
import {
  MAX_PERMIT2_EXPIRATION,
  PERMIT2_EXTERNAL_ABI,
  UNLIMITED_PERMIT2_AMOUNT,
  buildExternalTransferCall,
  buildExternalTransferChecks,
  checkPermitSingleForRelay,
  expectedAllowanceAfterPermit,
  isLayer1Max,
  isLayer2Unlimited,
  layer1ApproveCalldata,
  layer1ApprovePlan,
  permitSingleCalldata,
  permitSingleTypedData,
  permit2DomainSeparator,
} from './external-allowance-core.mjs';

const require = createRequire(import.meta.url);
const { TronWeb, Trx } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const cache = path.join(root, 'cache', 'tre-account');
const PASSKEY_RP_ID = 'localhost';
const PASSKEY_ORIGIN = 'https://localhost';
const MODES = ['native', 'solidity'];
const reportFile = (mode) => path.join(cache, `report-${mode}.json`);
const argv = process.argv.slice(2);

if (argv.includes('--compare')) {
  process.exitCode = compare();
} else {
  await rehearse();
}

function compare() {
  const reports = Object.fromEntries(MODES.map((m) => [m, fs.existsSync(reportFile(m)) ? JSON.parse(fs.readFileSync(reportFile(m), 'utf8')) : null]));
  for (const m of MODES) {
    if (reports[m]?.result !== 'PASS') {
      console.error(`REFUSED: ${path.relative(root, reportFile(m))} is missing or not PASS; run the rehearsal on both TREs first`);
      return 2;
    }
  }
  if (reports.native.buildId !== reports.solidity.buildId) {
    console.error(`REFUSED: builds differ (${reports.native.buildId} vs ${reports.solidity.buildId})`);
    return 2;
  }
  const rows = Object.keys(reports.native.energy)
    .filter((k) => k in reports.solidity.energy)
    .map((label) => {
      const native = reports.native.energy[label];
      const solidity = reports.solidity.energy[label];
      return { label, native, solidity, saved: solidity - native };
    });
  const width = Math.max(...rows.map((r) => r.label.length));
  console.log(`${'energy'.padEnd(width)}  ${'P256VERIFY'.padStart(10)}  ${'Solidity'.padStart(10)}  ${'saved'.padStart(10)}`);
  for (const r of rows) console.log(`${r.label.padEnd(width)}  ${String(r.native).padStart(10)}  ${String(r.solidity).padStart(10)}  ${String(r.saved).padStart(10)}`);
  const out = { buildId: reports.native.buildId, generatedAt: new Date().toISOString(), rows };
  fs.writeFileSync(path.join(cache, 'energy-compare.json'), JSON.stringify(out, null, 2) + '\n');
  return 0;
}

async function rehearse() {
  let host;
  try {
    for (let i = 0; i < argv.length; i += 1) if (argv[i] !== '--host' || argv[i + 1] === undefined) throw Error('Unknown argument ' + argv[i]); else i += 1;
    host = assertLoopbackHost(argv.includes('--host') ? argv[argv.indexOf('--host') + 1] : 'http://127.0.0.1:9091');
  } catch (e) {
    console.error('REFUSED: ' + e.message);
    process.exitCode = 2;
    return;
  }

  const FEE_LIMIT = 1_000_000_000;
  const SIGN_WINDOW_MS = 5 * 60 * 1000;
  const USDT = 1_000_000n;
  const coder = ethers.AbiCoder.defaultAbiCoder();
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const report = { startedAt: new Date().toISOString(), host, checks: [], energy: {}, txs: [] };
  const check = (name, pass, detail = null) => {
    report.checks.push({ name, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
    if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
  };

  const plainHttp = async (p, body) => (await fetch(`${host}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
  const chainId = chainIdFromGenesisBlockId((await plainHttp('wallet/getblockbynum', { num: 0 }))?.blockID);
  if (!chainId || PUBLIC_CHAIN_IDS[chainId]) {
    console.error(`REFUSED: chain id ${chainId} is not a private TRE chain`);
    process.exitCode = 2;
    return;
  }

  const artifacts = loadArtifacts();
  const readBuild = (name) => JSON.parse(fs.readFileSync(path.join(BUILD_DIR, name + '.json'), 'utf8'));
  const accountArt = readBuild('SyncAccount');
  const accountFactoryArt = readBuild('SyncAccountFactory');
  const permit2Art = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8'));
  const usdtArt = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/TronUsdtLike.evm.json'), 'utf8'));
  const ACC = new ethers.Interface(accountArt.abi);
  const AF = new ethers.Interface(accountFactoryArt.abi);
  const P2 = new ethers.Interface(permit2Art.abi);
  const NODE = artifacts.SyncEngineV3.iface;
  const NF = artifacts.SyncNodeFactory.iface;
  const ERC20 = new ethers.Interface([...TRC20_ABI, ...usdtArt.abi.filter((f) => f.type === 'function' && f.name === 'mint')]);
  const errorFragments = new Map();
  for (const iface of [ACC, AF, P2, NODE, NF, artifacts.DataNode.iface]) for (const f of iface.fragments) if (f.type === 'error') errorFragments.set(f.format('sighash'), f.format('full'));
  const errors = new ethers.Interface([...errorFragments.values()]);
  const chain = createChain({ host, expectedChainId: chainId, errors });
  const tw = new TronWeb({ fullHost: host });

  const accounts = parseTreAccounts(await (await fetch(`${host}/admin/accounts-json`)).json(), (k) => TronWeb.address.fromPrivateKey(k));
  if (!accounts || accounts.length < 7) throw Error('TRE must expose at least 7 test accounts');
  const [deployer, owner, co, relayer, ops, issuer, stranger] = accounts.slice(0, 7).map((a) => ({ ...a, ...normalizeTronAddress(a.address) }));
  const hex41Of = (evm) => '41' + String(evm).slice(2).toLowerCase();

  async function waitFinal(txID) {
    for (let i = 0; i < 40; i += 1) {
      try {
        const s = await chain.chainStatus(txID);
        if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
      } catch {
        /* node busy; keep polling */
      }
      await sleep(3000);
    }
    throw Error('outcome unknown for ' + txID + '; check the chain, do not resend');
  }

  /** Broadcasts once. An explicit refusal stops; an unknown response (timeout, HTTP 500) is resolved from the chain by txID. */
  async function broadcastAndWait(label, tx, privateKey) {
    const entry = { label, txID: tx.txID, status: 'BROADCASTING' };
    report.txs.push(entry);
    const sent = await chain.broadcastOnce(await tw.trx.sign(structuredClone(tx), privateKey));
    if (sent.result === false) throw Error(`${label}: node refused the broadcast (${sent.code}): ${sent.message}`);
    if (sent.result !== true) {
      entry.broadcastResponse = sent.error;
      console.log(`note  ${label}: broadcast response unknown (${sent.error}); checking the chain for ${tx.txID}, not resending`);
    }
    const r = await waitFinal(tx.txID);
    Object.assign(entry, { status: r.status, energy: r.energy, revert: r.revert ?? null });
    return r;
  }

  async function deploy(from, name, abi, bytecode, types = [], values = []) {
    const parameter = types.length ? coder.encode(types, values).slice(2) : '';
    const tx = await chain.buildDeploy({ ownerHex41: from.hex41, name, abi, bytecode: bytecode.replace(/^0x/, ''), parameter, feeLimit: FEE_LIMIT });
    const r = await broadcastAndWait(`deploy ${name}`, tx, from.privateKey);
    check(`${name} deployed`, r.status === 'SUCCESS' && !!r.contractHex41, `${tx.txID} energy ${r.energy}`);
    return normalizeTronAddress(r.contractHex41);
  }

  /** Builds the exact call, checks it, signs once, broadcasts once; `expect` FAILED asserts an on-chain revert. */
  async function send(acc, target, data, label, { expect = 'SUCCESS', revert = null } = {}) {
    const tx = await chain.buildTrigger({ ownerHex41: acc.hex41, targetHex41: target.hex41, data, feeLimit: FEE_LIMIT, windowMs: SIGN_WINDOW_MS });
    const problems = checkUserCallTx(ethers, tx, { ownerHex41: acc.hex41, targetHex41: target.hex41, data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
    if (problems.length) throw Error(`${label}: built call failed checks: ${problems.join('; ')}`);
    const r = await broadcastAndWait(label, tx, acc.privateKey);
    const pass = r.status === expect && (!revert || revert.test(r.revert ?? ''));
    check(`${label}: ${expect}`, pass, `${tx.txID} energy ${r.energy}${r.revert ? ' revert ' + r.revert : ''}`);
    if (expect === 'SUCCESS') report.energy[label] = r.energy;
    return r;
  }

  async function refused(label, from, target, iface, method, args, pattern) {
    const s = await chain.simulate(from.hex41, target.hex41, iface, method, args);
    check(label, !s.ok && pattern.test(s.reason), s.ok ? 'simulation succeeded' : s.reason);
  }

  const view = (target, iface, method, args = []) => chain.view(target.hex41, iface, method, args);
  const balanceOf = async (token, who) => BigInt(await view(token, ERC20, 'balanceOf', [toEvm(who.hex41)]));
  const sameAddress = (evm, hex41) => String(evm).toLowerCase() === toEvm(hex41);
  const nowSeconds = async () => Math.max(Math.floor((await chain.latestBlock()).timestampMs / 1000), Math.floor(Date.now() / 1000));

  // ---- signers: raw P-256 key (hardware-style, signs the 32-byte digest) and a software WebAuthn passkey
  const rawKey = p256.utils.randomPrivateKey();
  const rawPub = p256.getPublicKey(rawKey, false);
  const raw = { qx: ethers.hexlify(rawPub.slice(1, 33)), qy: ethers.hexlify(rawPub.slice(33)) };
  raw.id = p256SignerIdOf(ethers, raw);
  const makePasskey = () => {
    const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const jwk = publicKey.export({ format: 'jwk' });
    const key = { privateKey, qx: '0x' + Buffer.from(jwk.x, 'base64url').toString('hex'), qy: '0x' + Buffer.from(jwk.y, 'base64url').toString('hex'), signCount: 0 };
    key.id = p256SignerIdOf(ethers, key);
    return key;
  };
  const passkey = makePasskey();
  const otherPasskey = makePasskey();
  const policyFor = (key) => [webAuthnPolicyInit(ethers, { signerId: key.id, rpId: PASSKEY_RP_ID, origins: [PASSKEY_ORIGIN] })];

  const rawP256Sig = (digest, { highS = false } = {}) => {
    const sig = p256.sign(ethers.getBytes(digest), rawKey, { lowS: true });
    const s = highS ? P256_N - sig.s : sig.s;
    return coder.encode(['bytes32', 'bytes32'], [ethers.toBeHex(sig.r, 32), ethers.toBeHex(s, 32)]);
  };
  /** Raw P-256 signature over the 32-byte digest with a passkey's own key (what a policy must switch off). */
  const passkeyRawSig = (key, digest) => {
    const d = ethers.getBytes('0x' + Buffer.from(key.privateKey.export({ format: 'jwk' }).d, 'base64url').toString('hex'));
    const sig = p256.sign(ethers.getBytes(digest), d, { lowS: true });
    return coder.encode(['bytes32', 'bytes32'], [ethers.toBeHex(sig.r, 32), ethers.toBeHex(sig.s, 32)]);
  };
  /** navigator.credentials.get() equivalent: clientDataJSON with the digest as challenge, authenticatorData, ECDSA-SHA256. */
  const webAuthnSig = (key, digest, { flags = 0x05, challenge = digest, highS = false, origin = PASSKEY_ORIGIN, rpId = PASSKEY_RP_ID, clientDataJSON: fixed } = {}) => {
    key.signCount += 1;
    const clientDataJSON = fixed ?? webAuthnClientDataJSON(ethers, { digest: challenge, origin });
    const authenticatorData = webAuthnAuthenticatorData(ethers, { rpId, flags, signCount: key.signCount });
    const der = cryptoSign('sha256', Buffer.from(ethers.getBytes(webAuthnSignedBytes(ethers, { authenticatorData, clientDataJSON }))), { key: key.privateKey, dsaEncoding: 'ieee-p1363' });
    const r = BigInt('0x' + der.subarray(0, 32).toString('hex'));
    const low = p256LowS(BigInt('0x' + der.subarray(32).toString('hex')));
    return encodeWebAuthnAuth(ethers, { r, s: highS ? P256_N - low : low, authenticatorData, clientDataJSON });
  };
  const k1TypedSig = (acc, digest) => new ethers.SigningKey('0x' + acc.privateKey).sign(digest).serialized;
  let mode = null;
  const sigTuples = (sigs) => sortSignatures(sigs).map((s) => [s.scheme, s.signerId, s.data]);

  fs.mkdirSync(cache, { recursive: true });
  try {
    console.log('[0] Chain and P256VERIFY availability');
    const osaka = await chain.chainParameter('getAllowTvmOsaka');
    mode = osaka === 1 ? 'native' : 'solidity';
    report.mode = mode;
    report.chainId = chainId;
    report.buildId = artifacts.buildId;
    check('private TRE chain', true, `chainId ${chainId}, build ${artifacts.buildId}, getAllowTvmOsaka ${osaka ?? 0}`);
    const probe = async (vector) => {
      const r = await plainHttp('wallet/triggerconstantcontract', { owner_address: deployer.hex41, data: p256ProbeInitCode(vector), visible: false });
      return r?.result?.result === true ? r?.constant_result?.[0] ?? '' : null;
    };
    const probed = await probe(WYCHEPROOF_P256);
    check(
      mode === 'native' ? 'P256VERIFY at 0x100 accepts the Wycheproof vector (Osaka)' : '0x100 has no precompile; accounts fall back to P256.verifySolidity',
      mode === 'native' ? probed === '0'.repeat(63) + '1' : probed === '',
      `returned ${probed === '' ? 'empty' : probed}`,
    );

    console.log('\n[1] Fixtures, V3 node and SyncAccountFactory');
    const permit2 = await deploy(deployer, 'Permit2', permit2Art.abi, permit2Art.bytecode.object);
    const usdt = await deploy(issuer, 'TronUsdtLike', usdtArt.abi, usdtArt.bytecode.object);
    const dataNodeImpl = await deploy(deployer, 'DataNode', artifacts.DataNode.abi, artifacts.DataNode.bytecode, ['address'], [toEvm(permit2.hex41)]);
    const v3Impl = await deploy(deployer, 'SyncEngineV3', artifacts.SyncEngineV3.abi, artifacts.SyncEngineV3.bytecode, ['address'], [toEvm(permit2.hex41)]);
    const nodeFactory = await deploy(deployer, 'SyncNodeFactory', artifacts.SyncNodeFactory.abi, artifacts.SyncNodeFactory.bytecode, ['address', 'address', 'address'], [toEvm(dataNodeImpl.hex41), toEvm(deployer.hex41), toEvm(deployer.hex41)]);
    const node = normalizeTronAddress(hex41Of(await view(nodeFactory, NF, 'predictSpenderAddress', [toEvm(ops.hex41)])));
    await send(deployer, nodeFactory, NF.encodeFunctionData('createSpender', [toEvm(ops.hex41)]), 'createSpender(ops)');
    await send(deployer, nodeFactory, NF.encodeFunctionData('approveImplementation', [toEvm(v3Impl.hex41), 3]), 'approve V3 implementation');
    await send(deployer, nodeFactory, NF.encodeFunctionData('setImplementationTemplate', [toEvm(v3Impl.hex41)]), 'V3 as implementation template');
    await send(deployer, nodeFactory, NF.encodeFunctionData('upgradeSpenderWithData', [toEvm(node.hex41), NODE.encodeFunctionData('initializeV3')]), 'upgrade node to V3');
    check('node runs V3 with ops = node owner and the deployed Permit2', /^SyncEngine v3/.test(await view(node, NODE, 'version')) && sameAddress(await view(node, NODE, 'ops'), ops.hex41) && sameAddress(await view(node, NODE, 'permit2'), permit2.hex41));
    const accountFactory = await deploy(deployer, 'SyncAccountFactory', accountFactoryArt.abi, accountFactoryArt.evm.bytecode.object);
    const accountImpl = normalizeTronAddress(hex41Of(await view(accountFactory, AF, 'accountImplementation')));
    check('account implementation is bound to the factory and cannot be initialized directly',
      sameAddress(await view(accountImpl, ACC, 'factory'), accountFactory.hex41) &&
        !(await chain.simulate(deployer.hex41, accountImpl.hex41, ACC, 'initialize', [[[SIGNER_KIND_K1, toEvm(deployer.hex41), ethers.ZeroHash, ethers.ZeroHash, 1]], 1])).ok);

    // ---- batches
    const call = (target, iface, method, args) => ({ targetHex41: target.hex41, value: 0n, data: iface.encodeFunctionData(method, args) });
    const checkOf = (target, iface, method, args, types, values) => ({ targetHex41: target.hex41, data: iface.encodeFunctionData(method, args), resultHash: ethers.keccak256(coder.encode(types, values)) });
    const callTuples = (calls) => calls.map((c) => [toEvm(c.targetHex41), c.value, c.data]);
    const checkTuples = (checks) => checks.map((k) => [toEvm(k.targetHex41), k.data, k.resultHash]);
    const permit2AllowanceCheck = (account, amount, expiration) => checkOf(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)], ['uint160', 'uint48', 'uint48'], [amount, expiration, 0]);
    const permit2Approve = (amount, expiration) => call(permit2, P2, 'approve', [toEvm(usdt.hex41), toEvm(node.hex41), amount, expiration]);
    const permit2Allowance = async (account) => Array.from(await view(permit2, P2, 'allowance', [toEvm(account.hex41), toEvm(usdt.hex41), toEvm(node.hex41)]), (v) => BigInt(v));
    const signerInit = (kind, k1Hex41, key, weight) => [kind, k1Hex41 ? toEvm(k1Hex41) : ethers.ZeroAddress, key?.qx ?? ethers.ZeroHash, key?.qy ?? ethers.ZeroHash, weight];

    console.log('\n[2] createAndExecute: deploy + approve(Permit2, max) + Permit2.approve in one transaction');
    const signersA = [
      signerInit(SIGNER_KIND_K1, owner.hex41, null, 2),
      signerInit(SIGNER_KIND_K1, co.hex41, null, 1),
      signerInit(SIGNER_KIND_P256, null, raw, 1),
      signerInit(SIGNER_KIND_P256, null, passkey, 2),
    ];
    const saltA = ethers.hexlify(webcrypto.getRandomValues(new Uint8Array(32)));
    const accountA = predictAccountAddress({ factoryHex41: accountFactory.hex41, implementationHex41: accountImpl.hex41, signers: signersA, threshold: 2n, salt: saltA, proxyBytecode: '0x' + artifacts.TRC1967Proxy.bytecode, ethers });
    check('local TIP-26 prediction = factory.predictAccount', sameAddress(await view(accountFactory, AF, 'predictAccount', [signersA, 2, saltA]), accountA.hex41), accountA.base58);
    const expiration = (await nowSeconds()) + 86_400;
    const approveCalls = [call(usdt, ERC20, 'approve', [toEvm(permit2.hex41), MAX_UINT256]), permit2Approve(60n * USDT, expiration)];
    const approveChecks = (account) => [
      checkOf(usdt, ERC20, 'allowance', [toEvm(account.hex41), toEvm(permit2.hex41)], ['uint256'], [MAX_UINT256]),
      permit2AllowanceCheck(account, 60n * USDT, expiration),
    ];
    const createArgs = (checks, calls = approveCalls) => [signersA, 2, saltA, callTuples(calls), checkTuples(checks)];
    const wrongChecks = approveChecks(accountA);
    wrongChecks[0] = { ...wrongChecks[0], resultHash: ethers.keccak256(coder.encode(['uint256'], [1n])) };
    await send(owner, accountFactory, AF.encodeFunctionData('createAndExecute', createArgs(wrongChecks)), 'createAndExecute with a wrong post-check', { expect: 'FAILED', revert: /^CheckFailed\(0,/ });
    check('whole transaction rolled back: no account code, no TRC20 approval', (await chain.runtimeHash(accountA.hex41)) === null && BigInt(await view(usdt, ERC20, 'allowance', [toEvm(accountA.hex41), toEvm(permit2.hex41)])) === 0n);
    await refused('a failing inner call reverts the batch (CallFailed with the node error)', owner, accountFactory, AF, 'createAndExecute',
      createArgs([], [approveCalls[0], call(node, NODE, 'pullWithAllowance', [toEvm(accountA.hex41), toEvm(usdt.hex41), 1n])]), /^CallFailed\(1,/);
    await refused('non-signer cannot createAndExecute', stranger, accountFactory, AF, 'createAndExecute', createArgs(approveChecks(accountA)), /^InsufficientWeight\(0,2\)/);
    await refused('signer below threshold cannot createAndExecute alone', co, accountFactory, AF, 'createAndExecute', createArgs(approveChecks(accountA)), /^InsufficientWeight\(1,2\)/);
    await send(owner, accountFactory, AF.encodeFunctionData('createAndExecute', createArgs(approveChecks(accountA))), 'createAndExecute (deploy + 2 approvals + 2 checks)');
    const [amountA, expA, nonceA] = await permit2Allowance(accountA);
    check('account deployed at the predicted address and registered', !!(await chain.runtimeHash(accountA.hex41)) && (await view(accountFactory, AF, 'isAccount', [toEvm(accountA.hex41)])) === true);
    check('proxy implementation slot = factory account implementation', BigInt(await chain.storageAt(accountA.hex41, IMPLEMENTATION_SLOT)) === BigInt(toEvm(accountImpl.hex41)));
    check('TRC20 allowance(account → Permit2) = max; Permit2 allowance(account, token, node) = 60 USDT until expiration',
      BigInt(await view(usdt, ERC20, 'allowance', [toEvm(accountA.hex41), toEvm(permit2.hex41)])) === MAX_UINT256 && amountA === 60n * USDT && expA === BigInt(expiration) && nonceA === 0n);
    check('4 signers, total weight 6, threshold 2', (await view(accountA, ACC, 'getSigners'))[0].length === 4 && BigInt(await view(accountA, ACC, 'totalWeight')) === 6n && BigInt(await view(accountA, ACC, 'threshold')) === 2n);
    const replay = await chain.simulate(owner.hex41, accountFactory.hex41, AF, 'createAndExecute', createArgs(approveChecks(accountA)));
    check('createAndExecute again reuses the existing account', replay.ok && sameAddress(replay.result[0], accountA.hex41));

    console.log('\n[3] V3 pullWithAllowance from the account');
    await send(issuer, usdt, ERC20.encodeFunctionData('mint', [toEvm(accountA.hex41), 100n * USDT]), 'mint 100 USDT to the account');
    await refused('pull by a non-ops account refused', stranger, node, NODE, 'pullWithAllowance', [toEvm(accountA.hex41), toEvm(usdt.hex41), 1n], /OnlyOps/);
    await refused('pull above the Permit2 allowance refused', ops, node, NODE, 'pullWithAllowance', [toEvm(accountA.hex41), toEvm(usdt.hex41), 61n * USDT], /InsufficientAllowance/);
    const ops0 = await balanceOf(usdt, ops);
    await send(ops, node, NODE.encodeFunctionData('pullWithAllowance', [toEvm(accountA.hex41), toEvm(usdt.hex41), 40n * USDT]), 'ops pullWithAllowance 40 USDT from the account');
    check('40 USDT account → ops; Permit2 allowance 60 → 20', (await balanceOf(usdt, ops)) - ops0 === 40n * USDT && (await balanceOf(usdt, accountA)) === 60n * USDT && (await permit2Allowance(accountA))[0] === 20n * USDT);

    const relay = async (account, { calls, checks, deadline: fixedDeadline }) => {
      const nonce = BigInt(await view(account, ACC, 'nonce'));
      const deadline = fixedDeadline ?? (await nowSeconds()) + 3600;
      const digest = hashExecute(ethers, { chainId, accountHex41: account.hex41, calls, checks, nonce, deadline });
      return { digest, args: (sigs) => [callTuples(calls), checkTuples(checks), nonce, deadline, sigs] };
    };
    const ownerEntry = (digest) => ({ scheme: SCHEME_K1_TYPED, signerId: k1SignerIdOf(owner.hex41), data: k1TypedSig(owner, digest) });

    /**
     * A call verified with P-256 plus the identical call authorized by K1 signatures (control). Native: the P-256 call is
     * broadcast and its receipt energy must equal its simulation. Fallback: TRE 2.0 records a per-opcode trace of every
     * broadcast (VM.play → StructLogger.captureState → DebugTraceStore, skipped only for constant calls), which a
     * P256.verifySolidity call overflows, so the P-256 call is measured by simulation and the K1 control is broadcast
     * to reach the same state.
     */
    async function p256Step(label, from, target, iface, method, p256Args, k1Args) {
      const sim = await chain.simulate(from.hex41, target.hex41, iface, method, p256Args);
      check(`${label}: simulation`, sim.ok, sim.ok ? `energy ${sim.energy}` : sim.reason);
      const k1 = await chain.simulate(from.hex41, target.hex41, iface, method, k1Args);
      check(`K1 control: ${label}: simulation`, k1.ok, k1.ok ? `energy ${k1.energy}` : k1.reason);
      report.energy[`K1 control: ${label}`] = k1.energy;
      if (mode === 'native') {
        const r = await send(from, target, iface.encodeFunctionData(method, p256Args), label);
        check(`${label}: receipt energy = simulated energy`, r.energy === sim.energy, `${r.energy} / ${sim.energy}`);
      } else {
        report.energy[label] = sim.energy;
        const r = await send(from, target, iface.encodeFunctionData(method, k1Args), `${label} (state via the K1 control)`);
        check(`K1 control: ${label}: receipt energy = simulated energy`, r.energy === k1.energy, `${r.energy} / ${k1.energy}`);
      }
    }

    console.log('\n[4] Relayed raw P-256 + K1 TRON-message signatures (weights 1 + 1)');
    const r4 = await relay(accountA, { calls: [permit2Approve(50n * USDT, expiration)], checks: [permit2AllowanceCheck(accountA, 50n * USDT, expiration)] });
    check('local TIP-712 Execute digest = account.hashExecute', (await view(accountA, ACC, 'hashExecute', r4.args([]).slice(0, 4))) === r4.digest);
    const coSig = Trx.signMessageV2(ethers.getBytes(r4.digest), co.privateKey);
    check('tronweb signMessageV2 over the digest recovers to the co-signer', sameAddress(ethers.recoverAddress(tronSignedMessageDigest(ethers, r4.digest), coSig), co.hex41));
    const coEntry = { scheme: SCHEME_K1_TRON_MESSAGE, signerId: k1SignerIdOf(co.hex41), data: coSig };
    const rawEntry = { scheme: SCHEME_P256, signerId: raw.id, data: rawP256Sig(r4.digest) };
    check('raw P-256 signature verifies off chain (noble, low-s)', p256.verify(ethers.concat([...coder.decode(['bytes32', 'bytes32'], rawEntry.data)]).slice(2), ethers.getBytes(r4.digest), rawPub, { lowS: true }));
    const sorted4 = sigTuples([coEntry, rawEntry]);
    const rawIndex = sorted4.findIndex((s) => s[1] === raw.id);
    await refused('raw P-256 alone (weight 1 < 2) refused', relayer, accountA, ACC, 'executeWithSignatures', r4.args(sigTuples([rawEntry])), /^InsufficientWeight\(1,2\)/);
    await refused('signatures out of signerId order refused', relayer, accountA, ACC, 'executeWithSignatures', r4.args([...sorted4].reverse()), /^SignaturesNotSorted\(1\)/);
    await refused('P-256 signature over another digest refused', relayer, accountA, ACC, 'executeWithSignatures', r4.args(sigTuples([coEntry, { ...rawEntry, data: rawP256Sig(ethers.id('other')) }])), new RegExp(`^InvalidSignature\\(${rawIndex}\\)`));
    await refused('high-s (malleable) P-256 signature refused', relayer, accountA, ACC, 'executeWithSignatures', r4.args(sigTuples([coEntry, { ...rawEntry, data: rawP256Sig(r4.digest, { highS: true }) }])), new RegExp(`^InvalidSignature\\(${rawIndex}\\)`));
    const expired = await relay(accountA, { calls: [permit2Approve(50n * USDT, expiration)], checks: [], deadline: 1 });
    await refused('expired deadline refused', relayer, accountA, ACC, 'executeWithSignatures', expired.args([]), /^SignatureExpired\(1\)/);
    await p256Step('relay: raw P-256 + K1 TRON message', relayer, accountA, ACC, 'executeWithSignatures', r4.args(sorted4), r4.args(sigTuples([coEntry, ownerEntry(r4.digest)])));
    check('Permit2 allowance set to 50 USDT by the relayed batch; nonce 0 → 1', (await permit2Allowance(accountA))[0] === 50n * USDT && BigInt(await view(accountA, ACC, 'nonce')) === 1n);
    await refused('replaying the same signatures refused', relayer, accountA, ACC, 'executeWithSignatures', r4.args(sorted4), /^InvalidNonce\(1,0\)/);

    console.log('\n[5] WebAuthn origin policy set by the account, then a relayed passkey assertion (weight 2)');
    const r5 = await relay(accountA, { calls: [permit2Approve(60n * USDT, expiration)], checks: [permit2AllowanceCheck(accountA, 60n * USDT, expiration)] });
    const pk = (data) => sigTuples([{ scheme: SCHEME_WEBAUTHN, signerId: passkey.id, data }]);
    await refused('WebAuthn assertion refused while the passkey has no origin policy', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest))), /^InvalidSignature\(0\)/);
    const policyA = policyFor(passkey);
    await refused('setWebAuthnPolicies from outside the account refused', owner, accountA, ACC, 'setWebAuthnPolicies', [encodePolicyTuples(policyA)], /^OnlySelf/);
    await send(owner, accountA, ACC.encodeFunctionData('execute', [callTuples([call(accountA, ACC, 'setWebAuthnPolicies', [encodePolicyTuples(policyA)])]), []]), 'owner sets the passkey origin policy (self-call)');
    const [rpIdHashA, originsA] = await view(accountA, ACC, 'webAuthnPolicy', [passkey.id]);
    check('webAuthnPolicy(passkey) = (sha256(rpId), [keccak256(origin)])', rpIdHashA === policyA[0].rpIdHash && originsA.length === 1 && originsA[0] === policyA[0].originHashes[0], `${PASSKEY_RP_ID} / ${PASSKEY_ORIGIN}`);
    await refused('assertion from another origin refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { origin: 'https://evil.localhost' }))), /^InvalidSignature\(0\)/);
    await refused('assertion for another RP ID refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { rpId: 'evil.example' }))), /^InvalidSignature\(0\)/);
    const crossOrigin = `{"type":"webauthn.get","challenge":"${Buffer.from(ethers.getBytes(r5.digest)).toString('base64url')}","origin":"${PASSKEY_ORIGIN}","crossOrigin":true}`;
    await refused('cross-origin assertion refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { clientDataJSON: crossOrigin }))), /^InvalidSignature\(0\)/);
    await refused('raw P-256 signature by a passkey that has a policy refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(sigTuples([{ scheme: SCHEME_P256, signerId: passkey.id, data: passkeyRawSig(passkey, r5.digest) }])), /^InvalidSignature\(0\)/);
    await refused('assertion without user verification (UP only) refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { flags: 0x01 }))), /^InvalidSignature\(0\)/);
    await refused('assertion whose challenge is another digest refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { challenge: ethers.id('other') }))), /^InvalidSignature\(0\)/);
    await refused('high-s assertion refused', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest, { highS: true }))), /^InvalidSignature\(0\)/);
    await refused('passkey not registered on the account refused', relayer, accountA, ACC, 'executeWithSignatures',
      r5.args(sigTuples([{ scheme: SCHEME_WEBAUTHN, signerId: otherPasskey.id, data: webAuthnSig(otherPasskey, r5.digest) }])), /^UnknownSigner/);
    await p256Step('relay: WebAuthn passkey', relayer, accountA, ACC, 'executeWithSignatures', r5.args(pk(webAuthnSig(passkey, r5.digest))), r5.args(sigTuples([ownerEntry(r5.digest)])));
    check('Permit2 allowance set to 60 USDT by the passkey; nonce 1 → 2', (await permit2Allowance(accountA))[0] === 60n * USDT && BigInt(await view(accountA, ACC, 'nonce')) === 2n);
    const opsBefore5 = await balanceOf(usdt, ops);
    await send(ops, node, NODE.encodeFunctionData('pullWithAllowance', [toEvm(accountA.hex41), toEvm(usdt.hex41), 60n * USDT]), 'ops pullWithAllowance 60 USDT after the passkey approval');
    check('60 USDT account → ops; account balance 0; Permit2 allowance 0', (await balanceOf(usdt, ops)) - opsBefore5 === 60n * USDT && (await balanceOf(usdt, accountA)) === 0n && (await permit2Allowance(accountA))[0] === 0n);

    console.log('\n[6] Counterfactual passkey account (passkey or K1 recovery key, threshold 1): relayer creates + executes in one transaction');
    const signersB = [signerInit(SIGNER_KIND_P256, null, passkey, 1), signerInit(SIGNER_KIND_K1, owner.hex41, null, 1)];
    const policyB = policyFor(passkey);
    const saltB = ethers.hexlify(webcrypto.getRandomValues(new Uint8Array(32)));
    const accountB = predictAccountAddress({ factoryHex41: accountFactory.hex41, implementationHex41: accountImpl.hex41, signers: signersB, threshold: 1n, webAuthnPolicies: policyB, salt: saltB, proxyBytecode: '0x' + artifacts.TRC1967Proxy.bytecode, ethers });
    check('passkey account with its origin policy predicted locally = factory.predictAccountWithWebAuthn; no code yet',
      sameAddress(await view(accountFactory, AF, 'predictAccountWithWebAuthn', [signersB, 1, encodePolicyTuples(policyB), saltB]), accountB.hex41) && (await chain.runtimeHash(accountB.hex41)) === null, accountB.base58);
    check('the policy is part of the address (predictAccount without it differs)', !sameAddress(await view(accountFactory, AF, 'predictAccount', [signersB, 1, saltB]), accountB.hex41));
    const callsB = [call(usdt, ERC20, 'approve', [toEvm(permit2.hex41), MAX_UINT256])];
    const checksB = [checkOf(usdt, ERC20, 'allowance', [toEvm(accountB.hex41), toEvm(permit2.hex41)], ['uint256'], [MAX_UINT256])];
    const deadlineB = (await nowSeconds()) + 3600;
    const digestB = hashExecute(ethers, { chainId, accountHex41: accountB.hex41, calls: callsB, checks: checksB, nonce: 0n, deadline: deadlineB });
    const argsB = (sigs) => [signersB, 1, encodePolicyTuples(policyB), saltB, callTuples(callsB), checkTuples(checksB), 0, deadlineB, sigs];
    await refused('relayer without a signature cannot use the direct path', relayer, accountFactory, AF, 'createAndExecute', [signersB, 1, saltB, callTuples(callsB), checkTuples(checksB)], /^InsufficientWeight\(0,1\)/);
    await refused('assertion over another account domain refused', relayer, accountFactory, AF, 'createAndExecuteWithSignaturesAndWebAuthn',
      argsB(pk(webAuthnSig(passkey, hashExecute(ethers, { chainId, accountHex41: accountA.hex41, calls: callsB, checks: checksB, nonce: 0n, deadline: deadlineB })))), /^InvalidSignature\(0\)/);
    await refused('first transaction with an assertion from another origin refused', relayer, accountFactory, AF, 'createAndExecuteWithSignaturesAndWebAuthn',
      argsB(pk(webAuthnSig(passkey, digestB, { origin: 'https://evil.localhost' }))), /^InvalidSignature\(0\)/);
    await refused('first transaction with an assertion for another RP ID refused', relayer, accountFactory, AF, 'createAndExecuteWithSignaturesAndWebAuthn',
      argsB(pk(webAuthnSig(passkey, digestB, { rpId: 'evil.example' }))), /^InvalidSignature\(0\)/);
    await p256Step('relay: counterfactual passkey account create + execute', relayer, accountFactory, AF, 'createAndExecuteWithSignaturesAndWebAuthn', argsB(pk(webAuthnSig(passkey, digestB))), argsB(sigTuples([ownerEntry(digestB)])));
    check('initialization wrote the policy (version 2)', BigInt(await view(accountB, ACC, 'initializedVersion')) === 2n && (await view(accountB, ACC, 'webAuthnPolicy', [passkey.id]))[1].length === 1);
    check('passkey account deployed at the prediction; TRC20 allowance(account → Permit2) = max; nonce 1',
      !!(await chain.runtimeHash(accountB.hex41)) && BigInt(await view(usdt, ERC20, 'allowance', [toEvm(accountB.hex41), toEvm(permit2.hex41)])) === MAX_UINT256 && BigInt(await view(accountB, ACC, 'nonce')) === 1n);
    check('digest signed before deployment = deployed account.hashExecute', (await view(accountB, ACC, 'hashExecute', [callTuples(callsB), checkTuples(checksB), 0, deadlineB])) === digestB);

    console.log('\n[7] TRC-1271: Permit2 SignatureTransfer authorized by the account passkey');
    await send(issuer, usdt, ERC20.encodeFunctionData('mint', [toEvm(accountB.hex41), 50n * USDT]), 'mint 50 USDT to the passkey account');
    const permit = permitTransferTypedData({
      chainId, permit2Hex41: permit2.hex41, tokenHex41: usdt.hex41, amount: 30n * USDT, spenderHex41: node.hex41,
      nonce: nonceFromBytes(webcrypto.getRandomValues(new Uint8Array(32))), deadline: Math.floor(Date.now() / 1000) + PERMIT_DEADLINE_SECONDS,
    });
    const permitDigest = ethers.TypedDataEncoder.hash(permit.domain, permit.types, permit.message);
    const messageDigest = hashMessage(ethers, { chainId, accountHex41: accountB.hex41, hash: permitDigest });
    check('local SyncAccountMessage digest = account.hashMessage(permit digest)', (await view(accountB, ACC, 'hashMessage', [permitDigest])) === messageDigest);
    const sig1271 = encodeSignatures(ethers, [{ scheme: SCHEME_WEBAUTHN, signerId: passkey.id, data: webAuthnSig(passkey, messageDigest) }]);
    const foreign1271 = encodeSignatures(ethers, [{ scheme: SCHEME_WEBAUTHN, signerId: otherPasskey.id, data: webAuthnSig(otherPasskey, messageDigest) }]);
    check('isValidSignature(permit digest, passkey assertion) = 0x1626ba7e', (await view(accountB, ACC, 'isValidSignature', [permitDigest, sig1271])) === '0x1626ba7e');
    check('isValidSignature for another hash = 0xffffffff', (await view(accountB, ACC, 'isValidSignature', [ethers.id('other'), sig1271])) === '0xffffffff');
    check('isValidSignature for malformed bytes = 0xffffffff (no revert)', (await view(accountB, ACC, 'isValidSignature', [permitDigest, '0x1234'])) === '0xffffffff');
    check('isValidSignature for an unregistered passkey = 0xffffffff', (await view(accountB, ACC, 'isValidSignature', [permitDigest, foreign1271])) === '0xffffffff');
    const wrongOrigin1271 = encodeSignatures(ethers, [{ scheme: SCHEME_WEBAUTHN, signerId: passkey.id, data: webAuthnSig(passkey, messageDigest, { origin: 'https://evil.localhost' }) }]);
    check('isValidSignature for an assertion from another origin = 0xffffffff (same rule as executeWithSignatures)', (await view(accountB, ACC, 'isValidSignature', [permitDigest, wrongOrigin1271])) === '0xffffffff');
    const permitArgs = (signature, to = ops) => [toEvm(accountB.hex41), { permitted: permit.message.permitted, nonce: permit.message.nonce, deadline: permit.message.deadline }, { to: toEvm(to.hex41), requestedAmount: permit.message.permitted.amount }, signature];
    await refused('Permit2 rejects an unregistered passkey (InvalidContractSignature)', relayer, node, NODE, 'syncWithPermit', permitArgs(foreign1271), /InvalidContractSignature/);
    await refused('recipient other than ops refused', relayer, node, NODE, 'syncWithPermit', permitArgs(sig1271, relayer), /InvalidTargetAddress/);
    const data7 = syncWithPermitCalldata(ethers, { abis: { SyncEngineV2: artifacts.SyncEngineV2.abi }, typed: permit, fromHex41: accountB.hex41, opsHex41: ops.hex41, signature: sig1271 });
    check('page calldata equals the checked arguments', data7 === NODE.encodeFunctionData('syncWithPermit', permitArgs(sig1271)));
    const k1Sig1271 = encodeSignatures(ethers, [ownerEntry(messageDigest)]);
    check('isValidSignature(permit digest, K1 recovery key) = 0x1626ba7e', (await view(accountB, ACC, 'isValidSignature', [permitDigest, k1Sig1271])) === '0x1626ba7e');
    const opsBefore7 = await balanceOf(usdt, ops);
    await p256Step('relay: syncWithPermit with TRC-1271 passkey signature', relayer, node, NODE, 'syncWithPermit', permitArgs(sig1271), permitArgs(k1Sig1271));
    check('30 USDT passkey account → ops via Permit2 + TRC-1271', (await balanceOf(usdt, ops)) - opsBefore7 === 30n * USDT && (await balanceOf(usdt, accountB)) === 20n * USDT);
    await refused('replaying the permit refused', relayer, node, NODE, 'syncWithPermit', permitArgs(sig1271), /InvalidNonce/);

    console.log('\n[9] External wallet A grants SyncAccount S a long-lived Permit2 allowance; S pulls without a new A signature');
    const extOwner = issuer;
    const extRecipient = stranger;
    const P2_EXT = new ethers.Interface(PERMIT2_EXTERNAL_ABI);
    await send(issuer, usdt, ERC20.encodeFunctionData('mint', [toEvm(extOwner.hex41), 100n * USDT]), 'mint 100 USDT to external owner A');
    // Non-max non-zero first → clear-then-set (USDT-style), then max.
    await send(extOwner, usdt, ERC20.encodeFunctionData('approve', [toEvm(permit2.hex41), 7n * USDT]), 'A sets a mid TRC-20 allowance to Permit2');
    const midAllowance = BigInt(await view(usdt, ERC20, 'allowance', [toEvm(extOwner.hex41), toEvm(permit2.hex41)]));
    check('layer-1 plan for a mid allowance is clear-then-set', layer1ApprovePlan(midAllowance).action === 'clear-then-set');
    await send(extOwner, usdt, layer1ApproveCalldata(ethers, { permit2Hex41: permit2.hex41, amount: 0n }), 'A clears TRC-20 allowance to Permit2');
    check('after clear, allowance is 0', BigInt(await view(usdt, ERC20, 'allowance', [toEvm(extOwner.hex41), toEvm(permit2.hex41)])) === 0n);
    await send(extOwner, usdt, layer1ApproveCalldata(ethers, { permit2Hex41: permit2.hex41, amount: MAX_UINT256 }), 'A sets USDT.approve(Permit2, uint256.max)');
    check('USDT.allowance(A, Permit2) = uint256.max', isLayer1Max(await view(usdt, ERC20, 'allowance', [toEvm(extOwner.hex41), toEvm(permit2.hex41)])));

    const domainOnChain = await view(permit2, P2, 'DOMAIN_SEPARATOR');
    check('Permit2 DOMAIN_SEPARATOR matches the local computation', String(domainOnChain).toLowerCase() === permit2DomainSeparator(ethers, { chainId, permit2Hex41: permit2.hex41 }).toLowerCase());
    const [, , extNonce] = await view(permit2, P2, 'allowance', [toEvm(extOwner.hex41), toEvm(usdt.hex41), toEvm(accountA.hex41)]);
    const sigDeadline = (await nowSeconds()) + 600;
    const permitTyped = permitSingleTypedData({
      chainId,
      permit2Hex41: permit2.hex41,
      tokenHex41: usdt.hex41,
      spenderHex41: accountA.hex41,
      nonce: BigInt(extNonce),
      sigDeadline,
    });
    const ownerWallet = new ethers.Wallet('0x' + extOwner.privateKey);
    const permitSig = await ownerWallet.signTypedData(permitTyped.domain, permitTyped.types, permitTyped.message);
    check('PermitSingle recovers to external owner A', ethers.verifyTypedData(permitTyped.domain, permitTyped.types, permitTyped.message, permitSig).toLowerCase() === toEvm(extOwner.hex41).toLowerCase());
    check('relayer re-checks accept the PermitSingle', checkPermitSingleForRelay(ethers, {
      typed: permitTyped, signature: permitSig, ownerHex41: extOwner.hex41, tokenHex41: usdt.hex41, spenderHex41: accountA.hex41,
      permit2Hex41: permit2.hex41, chainId, domainSeparatorOnChain: domainOnChain, allowanceNonceOnChain: BigInt(extNonce), nowSeconds: await nowSeconds(),
    }).length === 0);
    const permitData = permitSingleCalldata(ethers, { ownerHex41: extOwner.hex41, typed: permitTyped, signature: permitSig });
    await send(relayer, permit2, permitData, 'relayer submits Permit2.permit(A → S, uint160.max / uint48.max)');
    const [l2Amt, l2Exp, l2Nonce] = await view(permit2, P2, 'allowance', [toEvm(extOwner.hex41), toEvm(usdt.hex41), toEvm(accountA.hex41)]);
    const afterPermit = expectedAllowanceAfterPermit({ priorNonce: extNonce });
    check('Permit2.allowance(A, USDT, S) = (uint160.max, uint48.max, priorNonce+1)',
      isLayer2Unlimited({ amount: l2Amt, expiration: l2Exp }) && BigInt(l2Nonce) === afterPermit.nonce,
      `${l2Amt},${l2Exp},${l2Nonce}`);
    await refused('replaying the same PermitSingle refused', relayer, permit2, P2_EXT, 'permit', [...P2_EXT.decodeFunctionData('permit', permitData)], /InvalidNonce/);

    const pullAmount = 15n * USDT;
    const recipientBefore = await balanceOf(usdt, extRecipient);
    const ownerBefore = await balanceOf(usdt, extOwner);
    const call9 = buildExternalTransferCall(ethers, {
      fromHex41: extOwner.hex41, toHex41: extRecipient.hex41, amount: pullAmount, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
    });
    const checks9 = buildExternalTransferChecks(ethers, {
      ownerHex41: extOwner.hex41, accountHex41: accountA.hex41, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
      recipientHex41: extRecipient.hex41, recipientBalanceAfter: recipientBefore + pullAmount, permit2Nonce: BigInt(l2Nonce),
    });
    const r9 = await relay(accountA, { calls: [call9], checks: checks9 });
    const tampered = buildExternalTransferCall(ethers, {
      fromHex41: extOwner.hex41, toHex41: ops.hex41, amount: pullAmount, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
    });
    await refused('tampered recipient after signing refused', relayer, accountA, ACC, 'executeWithSignatures',
      r9.args(pk(webAuthnSig(passkey, r9.digest))).map((arg, i) => (i === 0 ? [[toEvm(tampered.targetHex41), 0n, tampered.data]] : arg)),
      /^InvalidSignature\(0\)/);
    await p256Step(
      'relay: EXTERNAL_ALLOWANCE_TRANSFER via passkey',
      relayer, accountA, ACC, 'executeWithSignatures',
      r9.args(pk(webAuthnSig(passkey, r9.digest))),
      r9.args(sigTuples([ownerEntry(r9.digest)])),
    );
    {
      const [aStill, eStill] = await view(permit2, P2, 'allowance', [toEvm(extOwner.hex41), toEvm(usdt.hex41), toEvm(accountA.hex41)]);
      check('15 USDT A → B; S holds nothing; layer-2 still unlimited',
        (await balanceOf(usdt, extRecipient)) - recipientBefore === pullAmount
        && (await balanceOf(usdt, extOwner)) === ownerBefore - pullAmount
        && (await balanceOf(usdt, accountA)) === 0n
        && isLayer2Unlimited({ amount: aStill, expiration: eStill }));
    }

    // Second pull with no new A signature.
    const pull2 = 10n * USDT;
    const recipientMid = await balanceOf(usdt, extRecipient);
    const [, , nStill] = await view(permit2, P2, 'allowance', [toEvm(extOwner.hex41), toEvm(usdt.hex41), toEvm(accountA.hex41)]);
    const call9b = buildExternalTransferCall(ethers, {
      fromHex41: extOwner.hex41, toHex41: extRecipient.hex41, amount: pull2, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
    });
    const checks9b = buildExternalTransferChecks(ethers, {
      ownerHex41: extOwner.hex41, accountHex41: accountA.hex41, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
      recipientHex41: extRecipient.hex41, recipientBalanceAfter: recipientMid + pull2, permit2Nonce: BigInt(nStill),
    });
    const r9b = await relay(accountA, { calls: [call9b], checks: checks9b });
    await p256Step(
      'relay: second EXTERNAL_ALLOWANCE_TRANSFER without a new A signature',
      relayer, accountA, ACC, 'executeWithSignatures',
      r9b.args(pk(webAuthnSig(passkey, r9b.digest))),
      r9b.args(sigTuples([ownerEntry(r9b.digest)])),
    );
    const [amtAfter2, expAfter2, nonceAfter2] = await view(permit2, P2, 'allowance', [toEvm(extOwner.hex41), toEvm(usdt.hex41), toEvm(accountA.hex41)]);
    check('second pull succeeded; layer-2 amount/expiration still max; nonce unchanged by transferFrom',
      (await balanceOf(usdt, extRecipient)) - recipientMid === pull2
      && BigInt(amtAfter2) === UNLIMITED_PERMIT2_AMOUNT
      && BigInt(expAfter2) === MAX_PERMIT2_EXPIRATION
      && BigInt(nonceAfter2) === BigInt(nStill));

    // Revoke layer 2 → further pull fails.
    await send(extOwner, permit2, P2.encodeFunctionData('approve', [toEvm(usdt.hex41), toEvm(accountA.hex41), 0, MAX_PERMIT2_EXPIRATION]), 'A revokes Permit2.allowance to S');
    const call9c = buildExternalTransferCall(ethers, {
      fromHex41: extOwner.hex41, toHex41: extRecipient.hex41, amount: 1n * USDT, tokenHex41: usdt.hex41, permit2Hex41: permit2.hex41,
    });
    const r9c = await relay(accountA, { calls: [call9c], checks: [] });
    await refused('pull after layer-2 revoke refused', relayer, accountA, ACC, 'executeWithSignatures', r9c.args(sigTuples([ownerEntry(r9c.digest)])), /InsufficientAllowance|CallFailed/);

    console.log('\n[8] Signature verification energy per scheme (account.signatureWeight, constant call)');
    const probeDigest = ethers.id('sync-account energy probe');
    for (const [label, entry, weight] of [
      ['verify: K1 typed', { scheme: SCHEME_K1_TYPED, signerId: k1SignerIdOf(owner.hex41), data: k1TypedSig(owner, probeDigest) }, 2n],
      ['verify: raw P-256', { scheme: SCHEME_P256, signerId: raw.id, data: rawP256Sig(probeDigest) }, 1n],
      ['verify: WebAuthn passkey', { scheme: SCHEME_WEBAUTHN, signerId: passkey.id, data: webAuthnSig(passkey, probeDigest) }, 2n],
    ]) {
      const s = await chain.simulate(relayer.hex41, accountA.hex41, ACC, 'signatureWeight', [probeDigest, encodeSignatures(ethers, [entry])]);
      check(`${label}: weight ${weight}`, s.ok && BigInt(s.result[0]) === weight, s.ok ? `energy ${s.energy}` : s.reason);
      report.energy[label] = s.energy;
    }

    report.result = 'PASS';
    console.log(`\nPASS (${mode}) — ${report.checks.length} checks, ${report.txs.length} transactions`);
  } catch (e) {
    report.result = 'FAIL';
    report.error = e?.message ?? String(e);
    console.error('\nFAIL — ' + report.error);
    process.exitCode = 1;
  } finally {
    report.finishedAt = new Date().toISOString();
    fs.writeFileSync(reportFile(mode ?? 'unknown'), JSON.stringify(report, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n');
  }
}
