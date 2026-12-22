// Rehearses what the user authorization page (/approve) lets a user do, on a local TRE that already runs
// a governed deployment (default: the chain left by tre-gov-rehearsal, node 1 on SyncEngineV3). A fresh
// TRE account is the user; a USDT-like fixture (transfer returns false) is minted to it. Covered:
//   approve → anyone triggers sync → tokens reach ops; over-allowance refused; ops `maintain` takes the
//   whole remaining allowance at once; revoke (approve 0) stops pulls; an unlimited approval lets ops take
//   the entire balance; Permit2 approve → TIP-712 PermitTransferFrom signed with tronweb → the user
//   submits syncWithPermit → ops receives; wrong recipient / amount / signer, expired and replayed
//   signatures refused. Wallet signatures use tronweb on TRE throwaway keys. Loopback only.
//
//   node scripts/tre-approve-rehearsal.mjs [--host http://127.0.0.1:9090] [--manifest cache/tre-gov/manifest.json]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { PUBLIC_CHAIN_IDS, assertLoopbackHost, chainIdFromGenesisBlockId, parseTreAccounts } from './tre-core.mjs';
import {
  MAX_UINT256,
  PERMIT2_ABI,
  PERMIT_DEADLINE_SECONDS,
  TRC20_ABI,
  approveCalldata,
  checkUserCallTx,
  nonceFromBytes,
  nonceUnused,
  nonceWord,
  permit2DomainSeparator,
  permitSignedBy,
  permitTransferTypedData,
  syncWithPermitCalldata,
  tronTypedData,
} from './approve-core.mjs';
import { createChain, errorInterface, loadArtifacts, root, toEvm } from './chain.mjs';

const require = createRequire(import.meta.url);
const { TronWeb, Trx } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
let host;
let manifestFile;
try {
  for (let i = 0; i < argv.length; i += 1) if (!['--host', '--manifest'].includes(argv[i]) || argv[i + 1] === undefined) throw Error('Unknown argument ' + argv[i]); else i += 1;
  host = assertLoopbackHost(opt('--host', 'http://127.0.0.1:9090'));
  manifestFile = path.resolve(root, opt('--manifest', 'cache/tre-gov/manifest.json'));
  if (!fs.existsSync(manifestFile)) throw Error('No manifest at ' + path.relative(root, manifestFile) + '; run a TRE governance rehearsal first');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const cache = path.join(root, 'cache', 'tre-approve');
const FEE_LIMIT = 200_000_000;
const SIGN_WINDOW_MS = 5 * 60 * 1000;
const USDT = 1_000_000n;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { startedAt: new Date().toISOString(), host, manifest: path.relative(root, manifestFile), checks: [], energy: {} };

function check(name, pass, detail = null) {
  report.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}

const plainHttp = async (p, body) => (await fetch(`${host}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const genesis = await plainHttp('wallet/getblockbynum', { num: 0 });
const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
if (!chainId || PUBLIC_CHAIN_IDS[chainId]) {
  console.error(`REFUSED: chain id ${chainId} is not a private TRE chain`);
  process.exit(2);
}
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
if (manifest.chainId !== chainId) {
  console.error(`REFUSED: the manifest belongs to chain ${manifest.chainId}, the TRE runs ${chainId}; rerun the governance rehearsal`);
  process.exit(2);
}
const artifacts = loadArtifacts();
const permit2Art = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8'));
const usdtArt = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/TronUsdtLike.evm.json'), 'utf8'));
const errors = new ethers.Interface([...errorInterface(artifacts).fragments, ...new ethers.Interface(permit2Art.abi).fragments.filter((f) => f.type === 'error')]);
const chain = createChain({ host, expectedChainId: chainId, errors });
const tw = new TronWeb({ fullHost: host });

const accounts = parseTreAccounts(await (await fetch(`${host}/admin/accounts-json`)).json(), (k) => TronWeb.address.fromPrivateKey(k)).map((a) => ({ ...a, ...normalizeTronAddress(a.address) }));
if (accounts.length < 10) throw Error('TRE must expose 10 test accounts');
const m = manifest.hex41;
const opsAcc = accounts.find((a) => a.hex41 === m.nodeOwner);
if (!opsAcc) throw Error('The node owner of the manifest is not a TRE test account');
const [userAcc, relayerAcc, issuerAcc] = accounts.slice(7);
const node = { ...normalizeTronAddress(m.spender) };
const permit2 = { ...normalizeTronAddress(m.permit2) };
const NODE = artifacts.SyncEngineV3.iface;
const ERC20 = new ethers.Interface([...TRC20_ABI, ...usdtArt.abi.filter((f) => f.type === 'function' && f.name === 'mint')]);
const P2 = new ethers.Interface(PERMIT2_ABI);
const toBase58 = (hex41) => normalizeTronAddress(hex41).base58;

async function waitFinal(txID) {
  for (let i = 0; i < 20; i += 1) {
    const s = await chain.chainStatus(txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    await sleep(3000);
  }
  throw Error('outcome unknown for ' + txID + '; check the chain, do not resend');
}

/** What the page does for the connected wallet: build, check the exact call, sign once, send once. */
async function userCall(acc, targetHex41, data, label) {
  const tx = await chain.buildTrigger({ ownerHex41: acc.hex41, targetHex41, data, feeLimit: FEE_LIMIT, windowMs: SIGN_WINDOW_MS });
  const problems = checkUserCallTx(ethers, tx, { ownerHex41: acc.hex41, targetHex41, data, feeLimit: FEE_LIMIT, nowMs: Date.now() });
  check(`${label}: built call passes the page checks`, problems.length === 0, problems.join('; ') || null);
  const sent = await chain.broadcastOnce(await tw.trx.sign(structuredClone(tx), acc.privateKey));
  if (sent.result !== true) throw Error(`${label}: node refused the broadcast: ${sent.message ?? sent.error}`);
  const r = await waitFinal(tx.txID);
  check(`${label}: SUCCESS`, r.status === 'SUCCESS', `${tx.txID} energy ${r.energy}${r.revert ? ' revert ' + r.revert : ''}`);
  report.energy[label] = r.energy;
  return r;
}

async function refused(label, fromHex41, targetHex41, iface, method, args, pattern) {
  const s = await chain.simulate(fromHex41, targetHex41, iface, method, args);
  check(label, !s.ok && pattern.test(s.reason), s.ok ? 'simulation succeeded' : s.reason);
}

const balanceOf = async (token, acc) => BigInt(await chain.view(token.hex41, ERC20, 'balanceOf', [toEvm(acc.hex41)]));
const allowance = async (token, acc, spender) => BigInt(await chain.view(token.hex41, ERC20, 'allowance', [toEvm(acc.hex41), toEvm(spender.hex41)]));
const sameAddress = (evm, hex41) => String(evm).toLowerCase() === toEvm(hex41);

fs.rmSync(cache, { recursive: true, force: true });
fs.mkdirSync(cache, { recursive: true });
try {
  console.log('[0] What the page reads before asking for anything');
  const version = await chain.view(node.hex41, NODE, 'version');
  check('node 1 exists and runs a SyncEngine with pull functions', !!(await chain.runtimeHash(node.hex41)) && /^SyncEngine/.test(version), version);
  check('ops = owner = node owner (single key)', sameAddress(await chain.view(node.hex41, NODE, 'ops'), m.nodeOwner) && sameAddress(await chain.view(node.hex41, NODE, 'owner'), m.nodeOwner));
  check('node is not paused', (await chain.view(node.hex41, NODE, 'paused')) === false);
  const D = artifacts.DataNode.iface;
  const viaWallet = await tw.transactionBuilder.triggerConstantContract(node.base58, D.getFunction('ops').format('sighash'), { rawParameter: '' }, [], userAcc.base58);
  check('page read path (triggerConstantContract + DataNode ABI) returns the same ops', sameAddress(D.decodeFunctionResult('ops', '0x' + viaWallet.constant_result[0])[0], m.nodeOwner));
  check('node Permit2 is the manifest Permit2', sameAddress(await chain.view(node.hex41, NODE, 'permit2'), m.permit2));
  const domainOnChain = await chain.view(permit2.hex41, P2, 'DOMAIN_SEPARATOR');
  check('Permit2 DOMAIN_SEPARATOR equals the locally computed one (name Permit2, TRE chain id, Permit2 address)', domainOnChain === permit2DomainSeparator(ethers, { chainId, permit2Hex41: permit2.hex41 }), domainOnChain);

  console.log('\n[1] USDT-like fixture minted to a fresh user');
  const deploy = await chain.buildDeploy({ ownerHex41: issuerAcc.hex41, name: 'TronUsdtLike', abi: usdtArt.abi, bytecode: usdtArt.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit: 1_000_000_000 });
  await chain.broadcastOnce(await tw.trx.sign(structuredClone(deploy), issuerAcc.privateKey));
  const deployed = await waitFinal(deploy.txID);
  check('USDT-like fixture deployed', deployed.status === 'SUCCESS' && !!deployed.contractHex41);
  const usdt = normalizeTronAddress(deployed.contractHex41);
  await userCall(issuerAcc, usdt.hex41, ERC20.encodeFunctionData('mint', [toEvm(userAcc.hex41), 1000n * USDT]), 'issuer mints 1000 USDT to the user');
  const ops0 = await balanceOf(usdt, opsAcc);

  console.log('\n[2] Plain approve to the node');
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: node.hex41, amount: 100n * USDT }), 'user approves the node for exactly 100 USDT');
  check('allowance(user → node) = 100 USDT', (await allowance(usdt, userAcc, node)) === 100n * USDT);
  await userCall(relayerAcc, node.hex41, NODE.encodeFunctionData('sync', [toEvm(usdt.hex41), toEvm(userAcc.hex41), 60n * USDT]), 'an unrelated account triggers sync(60 USDT) from the user');
  check('60 USDT moved user → ops (not to the caller)', (await balanceOf(usdt, opsAcc)) - ops0 === 60n * USDT && (await balanceOf(usdt, userAcc)) === 940n * USDT && (await balanceOf(usdt, relayerAcc)) === 0n);
  await refused('sync above the remaining 40 USDT allowance refused', relayerAcc.hex41, node.hex41, NODE, 'sync', [toEvm(usdt.hex41), toEvm(userAcc.hex41), 50n * USDT], /SyncFailed/);
  await refused('maintain by a non-ops account refused', relayerAcc.hex41, node.hex41, NODE, 'maintain', [[toEvm(usdt.hex41)], [toEvm(userAcc.hex41)]], /OnlyOps/);
  await userCall(opsAcc, node.hex41, NODE.encodeFunctionData('maintain', [[toEvm(usdt.hex41)], [toEvm(userAcc.hex41)]]), 'ops calls maintain for the user');
  check('maintain took the whole remaining allowance (40 USDT) in one call', (await balanceOf(usdt, opsAcc)) - ops0 === 100n * USDT && (await allowance(usdt, userAcc, node)) === 0n);
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: node.hex41, amount: 30n * USDT }), 'user approves 30 USDT again');
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: node.hex41, amount: 0n }), 'user revokes (approve 0)');
  check('allowance(user → node) = 0 after the revoke', (await allowance(usdt, userAcc, node)) === 0n);
  await refused('sync after the revoke refused', relayerAcc.hex41, node.hex41, NODE, 'sync', [toEvm(usdt.hex41), toEvm(userAcc.hex41), 1n], /SyncFailed/);

  console.log('\n[3] Permit2 one-time signature (SignatureTransfer)');
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: permit2.hex41, amount: 200n * USDT }), 'user approves Permit2 for 200 USDT');
  const nonce = nonceFromBytes(webcrypto.getRandomValues(new Uint8Array(32)));
  check('random nonce unused in Permit2 nonceBitmap', nonceUnused(await chain.view(permit2.hex41, P2, 'nonceBitmap', [toEvm(userAcc.hex41), nonceWord(nonce)]), nonce));
  const blockSeconds = Math.floor((await chain.latestBlock()).timestampMs / 1000);
  const permitFor = (over = {}) => permitTransferTypedData({ chainId, permit2Hex41: permit2.hex41, tokenHex41: usdt.hex41, amount: 70n * USDT, spenderHex41: node.hex41, nonce, deadline: blockSeconds + PERMIT_DEADLINE_SECONDS, ...over });
  const signAs = (acc, typed) => {
    const t = tronTypedData(typed, toBase58);
    return Trx._signTypedData(t.domain, t.types, t.message, acc.privateKey);
  };
  const typed = permitFor();
  const signature = signAs(userAcc, typed);
  check('user TIP-712 signature (TRON-address form) recovers to the user', permitSignedBy(ethers, typed, signature, userAcc.hex41));
  const args = (over = {}) => {
    const t = over.typed ?? typed;
    return [toEvm(userAcc.hex41), { permitted: t.message.permitted, nonce: t.message.nonce, deadline: t.message.deadline },
      { to: over.to ?? toEvm(opsAcc.hex41), requestedAmount: over.requested ?? t.message.permitted.amount }, over.signature ?? signature];
  };
  await refused('recipient other than ops refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ to: toEvm(relayerAcc.hex41) }), /InvalidTargetAddress/);
  await refused('requested amount other than the signed amount refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ requested: 69n * USDT }), /InvalidParams/);
  await refused('signature from another account refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ signature: signAs(relayerAcc, typed) }), /InvalidSigner/);
  const expired = permitFor({ deadline: blockSeconds - 1 });
  await refused('expired signature refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ typed: expired, signature: signAs(userAcc, expired) }), /SignatureExpired/);
  const overPermit2 = permitFor({ amount: 201n * USDT });
  await refused('signature above the Permit2 allowance refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ typed: overPermit2, signature: signAs(userAcc, overPermit2) }), /TRANSFER_FROM_FAILED/);
  const anyone = await chain.simulate(relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args());
  check('whoever holds the signature could submit it (simulated from an unrelated account)', anyone.ok, anyone.ok ? null : anyone.reason);
  const data = syncWithPermitCalldata(ethers, { abis: { SyncEngineV2: artifacts.SyncEngineV2.abi }, typed, fromHex41: userAcc.hex41, opsHex41: opsAcc.hex41, signature });
  check('page calldata equals the checked arguments', data === NODE.encodeFunctionData('syncWithPermit', args()));
  // The page has the wallet's tronweb build calls from the signature text plus rawParameter; TRE builds
  // live ~12 h, so only the signing-window finding is expected here.
  for (const [label, target, sig, calldata] of [
    ['approve', usdt, ERC20.getFunction('approve').format('sighash'), approveCalldata(ethers, { spenderHex41: node.hex41, amount: 1n })],
    ['syncWithPermit', node, NODE.getFunction('syncWithPermit').format('sighash'), data],
  ]) {
    const built = await tw.transactionBuilder.triggerSmartContract(target.base58, sig, { feeLimit: FEE_LIMIT, callValue: 0, rawParameter: calldata.slice(10) }, [], userAcc.base58);
    const problems = checkUserCallTx(ethers, built.transaction, { ownerHex41: userAcc.hex41, targetHex41: target.hex41, data: calldata, feeLimit: FEE_LIMIT, nowMs: Date.now() });
    check(`page build path (tronweb signature text + rawParameter) yields the exact ${label} call`, problems.length === 1 && /signing window/.test(problems[0]), problems.join('; '));
  }
  const pageRead = await tw.transactionBuilder.triggerConstantContract(node.base58, NODE.getFunction('syncWithPermit').format('sighash'), { rawParameter: data.slice(10) }, [], userAcc.base58);
  check('page simulation path (triggerConstantContract) succeeds for the signed permit', pageRead?.result?.result === true && pageRead.transaction?.ret?.[0]?.ret !== 'FAILED');
  const opsBefore = await balanceOf(usdt, opsAcc);
  await userCall(userAcc, node.hex41, data, 'user submits syncWithPermit (70 USDT)');
  check('70 USDT moved user → ops; Permit2 allowance 200 → 130', (await balanceOf(usdt, opsAcc)) - opsBefore === 70n * USDT && (await allowance(usdt, userAcc, permit2)) === 130n * USDT);
  check('nonce now used', !nonceUnused(await chain.view(permit2.hex41, P2, 'nonceBitmap', [toEvm(userAcc.hex41), nonceWord(nonce)]), nonce));
  await refused('replaying the same signature refused', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args(), /InvalidNonce/);
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: permit2.hex41, amount: 0n }), 'user revokes Permit2 (approve 0)');
  const later = permitFor({ nonce: nonce + 1n });
  await refused('a new signature after the Permit2 revoke cannot move tokens', relayerAcc.hex41, node.hex41, NODE, 'syncWithPermit', args({ typed: later, signature: signAs(userAcc, later) }), /TRANSFER_FROM_FAILED/);

  console.log('\n[4] What an unlimited approval means');
  const userLeft = await balanceOf(usdt, userAcc);
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: node.hex41, amount: MAX_UINT256 }), 'user approves the node without limit');
  const opsBeforeAll = await balanceOf(usdt, opsAcc);
  await userCall(opsAcc, node.hex41, NODE.encodeFunctionData('maintain', [[toEvm(usdt.hex41)], [toEvm(userAcc.hex41)]]), 'ops calls maintain under the unlimited approval');
  check(`maintain took the user's entire balance (${userLeft / USDT} USDT)`, (await balanceOf(usdt, userAcc)) === 0n && (await balanceOf(usdt, opsAcc)) - opsBeforeAll === userLeft);
  await userCall(userAcc, usdt.hex41, approveCalldata(ethers, { spenderHex41: node.hex41, amount: 0n }), 'user revokes the unlimited approval');

  report.result = 'PASS';
  console.log(`\nPASS — ${report.checks.length} checks`);
} catch (e) {
  report.result = 'FAIL';
  report.error = e?.message ?? String(e);
  console.error('\nFAIL — ' + report.error);
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  fs.writeFileSync(path.join(cache, 'report.json'), JSON.stringify(report, (k, v) => (typeof v === 'bigint' ? v.toString() : v), 2) + '\n');
}
