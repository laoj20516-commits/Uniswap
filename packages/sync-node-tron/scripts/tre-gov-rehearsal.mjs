// Rehearses the Nile governance flow on a fresh local TRE with the same deployer and service code the
// Nile signer page uses. Wallet signatures are produced with tronweb sign / multiSign on TRE throwaway
// keys, which yields the same signed-transaction shape TronLink returns. Loopback hosts only.
//
//   node scripts/tre-gov-rehearsal.mjs [--host http://127.0.0.1:9090] [--delay 60]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { PUBLIC_CHAIN_IDS, assertLoopbackHost, chainIdFromGenesisBlockId, parseTreAccounts } from './tre-core.mjs';
import { ACTIONS, GOVERNANCE_PERMISSION_ID, MIGRATE_ACTION, governanceOperation } from './gov-core.mjs';
import { multisigOperation } from './msig-core.mjs';
import { createChain, errorInterface, loadArtifacts, root, toEvm } from './chain.mjs';
import { deployGovernedStack, deployMultisig, parseGovConfig } from './gov-deploy.mjs';
import { createGovService } from './gov-service.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { ethers } = require('ethers');
const { normalizeTronAddress } = require('./tron-address.cjs');

const argv = process.argv.slice(2);
const opt = (name, fallback) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : fallback);
let host;
let delay;
try {
  for (let i = 0; i < argv.length; i += 1) if (!['--host', '--delay'].includes(argv[i]) || argv[i + 1] === undefined) throw Error('Unknown argument ' + argv[i]); else i += 1;
  host = assertLoopbackHost(opt('--host', 'http://127.0.0.1:9090'));
  delay = Number(opt('--delay', '60'));
  if (!Number.isInteger(delay) || delay < 60 || delay > 3600) throw Error('--delay must be 60..3600 seconds');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const cache = path.join(root, 'cache', 'tre-gov');
const files = {
  state: path.join(cache, 'deploy-state.json'),
  manifest: path.join(cache, 'manifest.json'),
  msigState: path.join(cache, 'msig-deploy-state.json'),
  msigManifest: path.join(cache, 'msig-manifest.json'),
  pending: path.join(cache, 'pending.json'),
  log: path.join(cache, 'gov-log.jsonl'),
  report: path.join(cache, 'report.json'),
};
const FEE_LIMIT = 1_000_000_000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { startedAt: new Date().toISOString(), host, checks: [] };

function check(name, pass, detail = null) {
  report.checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
async function rejects(name, fn, pattern) {
  try {
    await fn();
  } catch (e) {
    const msg = e?.message ?? String(e);
    return check(name, pattern.test(msg), msg.slice(0, 160));
  }
  return check(name, false, 'did not throw');
}

const plainHttp = async (p, body) => (await fetch(`${host}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const genesis = await plainHttp('wallet/getblockbynum', { num: 0 });
const chainId = chainIdFromGenesisBlockId(genesis?.blockID);
if (!chainId || PUBLIC_CHAIN_IDS[chainId]) {
  console.error(`REFUSED: chain id ${chainId} is not a private TRE chain`);
  process.exit(2);
}
const artifacts = loadArtifacts();
const errors = errorInterface(artifacts);
const chain = createChain({ host, expectedChainId: chainId, errors });
const tw = new TronWeb({ fullHost: host });

const accounts = parseTreAccounts(await (await fetch(`${host}/admin/accounts-json`)).json(), (k) => TronWeb.address.fromPrivateKey(k));
if (!accounts || accounts.length < 7) throw Error('TRE must expose at least 7 test accounts');
const [deployerAcc, aAcc, bAcc, cAcc, govAcc, ownerAcc, outsiderAcc] = accounts.map((a) => ({ ...a, ...normalizeTronAddress(a.address) }));

fs.rmSync(cache, { recursive: true, force: true });
const config = parseGovConfig({ network: 'tre', governance: govAcc.base58, signers: [aAcc.base58, bAcc.base58, cAcc.base58], threshold: 2, nodeOwner: ownerAcc.base58, timelockDelaySeconds: delay });
const serviceFiles = { manifestFile: files.manifest, msigManifestFile: files.msigManifest, pendingFile: files.pending, logFile: files.log };
const service = createGovService({ chain, config, artifacts, ...serviceFiles, broadcastEnabled: true, feeLimit: FEE_LIMIT });
const readOnly = createGovService({ chain, config, artifacts, ...serviceFiles, broadcastEnabled: false, feeLimit: FEE_LIMIT });
report.energy = {};

// What a wallet does: sign the exact transaction it was shown (owner permission or active permission 2).
const walletSign = (acc, tx) => tw.trx.sign(structuredClone(tx), acc.privateKey);
const walletCosign = (acc, tx) => tw.trx.multiSign(structuredClone(tx), acc.privateKey, GOVERNANCE_PERMISSION_ID);

async function waitFinal(txID) {
  for (let i = 0; i < 40; i += 1) {
    await sleep(3000);
    const s = await service.receipt(txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
  }
  throw Error('outcome unknown for ' + txID + '; check the chain, do not resend');
}

async function mineUntil(etaSeconds) {
  const deadline = Date.now() + (delay + 120) * 1000;
  for (;;) {
    const b = await chain.latestBlock();
    if (b.timestampMs / 1000 >= etaSeconds) return b;
    if (Date.now() > deadline) throw Error('block time never reached ETA');
    await sleep(3000);
    const r = await plainHttp('tre', { jsonrpc: '2.0', id: 1, method: 'tre_mine', params: [] });
    if (r?.error) throw Error('tre_mine failed: ' + r.error.message);
  }
}

try {
  console.log('[0] fresh TRE and the Permit2 fixture');
  check('governance account has default permissions', (await service.permissionStatus()).status === 'default');
  const permit2Art = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/Permit2.evm.json'), 'utf8'));
  const permit2Tx = await chain.buildDeploy({ ownerHex41: deployerAcc.hex41, name: 'Permit2', abi: permit2Art.abi, bytecode: permit2Art.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit: FEE_LIMIT });
  await chain.broadcastOnce(await walletSign(deployerAcc, permit2Tx));
  for (let i = 0; i < 20 && (await chain.chainStatus(permit2Tx.txID)).status !== 'SUCCESS'; i += 1) await sleep(3000);
  const permit2Hex41 = (await chain.chainStatus(permit2Tx.txID)).contractHex41;
  check('Permit2 fixture deployed', !!permit2Hex41 && !!(await chain.runtimeHash(permit2Hex41)));

  console.log('\n[1] Governance account converts itself to 2-of-3 (signed by its own wallet)');
  await rejects('governance build refused before deployment', () => service.buildGovernance('create', 'schedule'), /No deployment manifest/);
  await rejects('deployer refused while governance is not 2-of-3', () => deployGovernedStack({ chain, config, artifacts, deployer: { ...deployerAcc, sign: (tx) => walletSign(deployerAcc, tx) }, permit2Hex41, stateFile: files.state, manifestFile: files.manifest, feeLimit: FEE_LIMIT, log: () => {} }), /not yet the 2-of-3/);
  const perm = await service.buildPermission();
  check('permission update built with a signing window', perm.tx.raw_data.expiration - Date.now() > 25 * 60 * 1000, new Date(perm.tx.raw_data.expiration).toISOString());
  await rejects('broadcast refused without signature', () => service.broadcast({ txID: perm.tx.txID }), /Not enough signatures/);
  await rejects('signature from another account refused', async () => service.submitSignature({ txID: perm.tx.txID, signed: await tw.trx.multiSign(structuredClone(perm.tx), outsiderAcc.privateKey, 0) }), /Chain rejected|Only the governance account/);
  await rejects('second build refused while one is being signed', () => service.buildPermission(), /still being signed/);
  await service.submitSignature({ txID: perm.tx.txID, signed: await walletSign(govAcc, perm.tx) });
  await rejects('broadcast refused when the service runs without --enable-broadcast', () => readOnly.broadcast({ txID: perm.tx.txID }), /disabled/);
  const sent = await service.broadcast({ txID: perm.tx.txID });
  check('permission update accepted by the node', sent.response.result === true, sent.response.message);
  await rejects('second broadcast of the same transaction refused', () => service.broadcast({ txID: perm.tx.txID }), /Already sent/);
  const permReceipt = await waitFinal(perm.tx.txID);
  check('permission update SUCCESS', permReceipt.status === 'SUCCESS', perm.tx.txID);
  check('governance account is now 2-of-3 over A/B/C, active trigger-only', (await service.permissionStatus()).status === 'converted');

  console.log('\n[2] Deployer: implementations, Timelock, Factory, hand-over');
  const deployer = { hex41: deployerAcc.hex41, base58: deployerAcc.base58, sign: (tx) => walletSign(deployerAcc, tx) };
  const manifest = await deployGovernedStack({ chain, config, artifacts, deployer, permit2Hex41, stateFile: files.state, manifestFile: files.manifest, feeLimit: FEE_LIMIT });
  const rerun = await deployGovernedStack({ chain, config, artifacts, deployer, permit2Hex41, stateFile: files.state, manifestFile: files.manifest, feeLimit: FEE_LIMIT, log: () => {} });
  check('deployer rerun resumes from chain state without sending anything', JSON.stringify(rerun.hex41) === JSON.stringify(manifest.hex41));
  report.manifest = { base58: manifest.base58 };

  console.log('\n[3] Governance through the Timelock, co-signed by wallets A and B');
  for (const action of ACTIONS) {
    const sched = await service.buildGovernance(action, 'schedule');
    check(`${action}: schedule built with Permission_id 2`, sched.tx.raw_data.contract[0].Permission_id === 2);
    if (action === 'create') {
      await rejects('co-signature from a non-signer refused', async () => service.submitSignature({ txID: sched.tx.txID, signed: await walletCosign(ownerAcc, sched.tx) }), /Chain rejected|not from signer/);
      await rejects('tampered signed copy refused', async () => {
        const forged = await walletCosign(aAcc, sched.tx);
        forged.raw_data_hex = forged.raw_data_hex.replace(/.$/, (c) => (c === '0' ? '1' : '0'));
        return service.submitSignature({ txID: sched.tx.txID, signed: forged });
      }, /same transaction/);
    }
    let pending = await service.submitSignature({ txID: sched.tx.txID, signed: await walletCosign(aAcc, sched.tx) });
    check(`${action}: one signature is weight 1/2`, pending.weight.current === 1 && pending.weight.threshold === 2 && !pending.weight.enough);
    if (action === 'create') {
      await rejects('broadcast refused with 1 of 3', () => service.broadcast({ txID: sched.tx.txID }), /Not enough signatures/);
      await rejects('same signer twice refused', async () => service.submitSignature({ txID: sched.tx.txID, signed: { ...pending.tx, signature: [...pending.tx.signature, pending.tx.signature[0]] } }), /Chain rejected|different authorized key/);
    }
    pending = await service.submitSignature({ txID: sched.tx.txID, signed: await walletCosign(bAcc, pending.tx) });
    check(`${action}: A + B reach the threshold`, pending.weight.enough && pending.approved.length === 2);
    await service.broadcast({ txID: sched.tx.txID });
    check(`${action}: scheduleBatch SUCCESS`, (await waitFinal(sched.tx.txID)).status === 'SUCCESS');
    await rejects(`${action}: execute refused before the delay`, () => service.buildGovernance(action, 'execute'), /waiting until/);
    if (action === 'create') await rejects('next action refused before this one is executed', () => service.buildGovernance('upgrade-v2', 'schedule'), /must be executed before/);
    const st = await service.state();
    await mineUntil(Date.parse(st.actions[action].etaUtc) / 1000);
    const exec = await service.buildGovernance(action, 'execute');
    let ep = await service.submitSignature({ txID: exec.tx.txID, signed: await walletCosign(cAcc, exec.tx) });
    ep = await service.submitSignature({ txID: exec.tx.txID, signed: await walletCosign(aAcc, ep.tx) });
    check(`${action}: execute co-signed by C + A`, ep.weight.enough);
    await service.broadcast({ txID: exec.tx.txID });
    check(`${action}: executeBatch SUCCESS`, (await waitFinal(exec.tx.txID)).status === 'SUCCESS');
    const after = await service.state();
    check(`${action}: operation Done`, after.actions[action].state === 'Done');
    const expected = { create: ['DataNode', 1], 'upgrade-v2': ['SyncEngineV2', 2], 'upgrade-v3': ['SyncEngineV3', 3] }[action];
    check(`${action}: spender at predicted address runs ${expected[0]} (initialized ${expected[1]})`,
      after.spender.exists && after.spender.implementation === expected[0] && after.spender.initializedVersion === expected[1] && after.spender.ownerIsNodeOwner && after.spender.opsIsNodeOwner,
      `${after.spender.address} ${after.spender.version}`);
  }
  await rejects('nothing left to schedule', () => service.buildGovernance('upgrade-v3', 'schedule'), /already Done/);

  const discardProbe = await service.buildGovernance('create', 'schedule').catch((e) => e);
  check('Done actions cannot be rebuilt', discardProbe instanceof Error);

  console.log('\n[4] Contract multisig: deploy, then the governance account hands the Timelock over');
  await rejects('migration refused before the multisig exists', () => service.buildGovernance(MIGRATE_ACTION, 'schedule'), /Deploy the multisig first/);
  const msigManifest = await deployMultisig({ chain, config, artifacts, deployer, manifestFile: files.manifest, msigManifestFile: files.msigManifest, stateFile: files.msigState, feeLimit: FEE_LIMIT });
  report.energy['deploy SyncNodeMultisig'] = JSON.parse(fs.readFileSync(files.msigState, 'utf8')).steps['deploy SyncNodeMultisig'].energy;
  const msigRerun = await deployMultisig({ chain, config, artifacts, deployer, manifestFile: files.manifest, msigManifestFile: files.msigManifest, stateFile: files.msigState, feeLimit: FEE_LIMIT, log: () => {} });
  check('multisig deployer rerun sends nothing', msigRerun.hex41.multisig === msigManifest.hex41.multisig);
  report.manifest.multisig = msigManifest.base58.multisig;
  await rejects('multisig refuses to build before the migration', () => service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'create-node-2', phase: 'schedule' }), /not with the multisig yet/);
  {
    const action = MIGRATE_ACTION;
    const sched = await service.buildGovernance(action, 'schedule');
    let pending = await service.submitSignature({ txID: sched.tx.txID, signed: await walletCosign(aAcc, sched.tx) });
    pending = await service.submitSignature({ txID: sched.tx.txID, signed: await walletCosign(bAcc, pending.tx) });
    await service.broadcast({ txID: sched.tx.txID });
    check(`${action}: scheduleBatch SUCCESS (A + B)`, (await waitFinal(sched.tx.txID)).status === 'SUCCESS');
    await mineUntil(Date.parse((await service.state()).actions[action].etaUtc) / 1000);
    const exec = await service.buildGovernance(action, 'execute');
    let ep = await service.submitSignature({ txID: exec.tx.txID, signed: await walletCosign(cAcc, exec.tx) });
    ep = await service.submitSignature({ txID: exec.tx.txID, signed: await walletCosign(aAcc, ep.tx) });
    await service.broadcast({ txID: exec.tx.txID });
    const r = await waitFinal(exec.tx.txID);
    check(`${action}: executeBatch SUCCESS (C + A)`, r.status === 'SUCCESS', `energy ${r.energy}`);
  }
  const migrated = (await service.state()).multisig;
  check('Timelock roles: multisig holds proposer/executor/canceller, governance account holds none', migrated.migrated
    && Object.values(migrated.roles.multisig).every(Boolean) && !Object.values(migrated.roles.governance).some(Boolean));
  const m = service.readManifest();
  const T = artifacts.TimelockController.iface;
  const op2 = multisigOperation(ethers, { manifest: m, action: 'create-node-2', abis: service.abis });
  const govProbe = await chain.simulate(govAcc.hex41, m.hex41.timelock, T, 'scheduleBatch', [op2.targets, op2.values, op2.payloads, op2.predecessor, op2.salt, delay]);
  check('governance account can no longer schedule on the Timelock', !govProbe.ok, govProbe.reason);
  const migOp = governanceOperation(ethers, { manifest: m, action: MIGRATE_ACTION, abis: service.abis });
  const reMigrate = await chain.simulate(m.hex41.multisig, m.hex41.timelock, T, 'scheduleBatch', [migOp.targets, migOp.values, migOp.payloads, migOp.predecessor, migOp.salt, delay]);
  check('the migration operation cannot be scheduled again', !reMigrate.ok, reMigrate.reason);

  console.log('\n[5] create-node-2 through the multisig (each signer sends an ordinary contract call)');
  async function msigStep(acc, body, label, svc = service) {
    const built = await svc.buildMultisig({ signer: acc.base58, ...body });
    check(`${label}: built for ${acc === aAcc ? 'A' : acc === bAcc ? 'B' : 'C'} under the owner permission`, (built.tx.raw_data.contract[0].Permission_id ?? 0) === 0);
    const p = await svc.submitSignature({ txID: built.tx.txID, signed: await walletSign(acc, built.tx) });
    if (!p.weight.enough || p.approved.length !== 1) throw Error(`${label}: single signature not enough`);
    await svc.broadcast({ txID: built.tx.txID });
    const r = await waitFinal(built.tx.txID);
    check(`${label}: SUCCESS`, r.status === 'SUCCESS', `energy ${r.energy}`);
    report.energy[label] = r.energy;
    return r;
  }
  await rejects('outsider cannot build a multisig transaction', () => service.buildMultisig({ signer: outsiderAcc.base58, step: 'submit', action: 'create-node-2', phase: 'schedule' }), /Connect wallet A, B or C/);
  {
    const built = await service.buildMultisig({ signer: aAcc.base58, step: 'submit', action: 'create-node-2', phase: 'schedule' });
    // tronweb's sign() refuses a foreign key locally; its multisig flag skips that check, like a forged wallet response.
    const forged = await tw.trx.sign(structuredClone(built.tx), bAcc.privateKey, false, true);
    await rejects('another signer cannot sign a transaction built for A', () => service.submitSignature({ txID: built.tx.txID, signed: forged }), /Chain rejected|Only the wallet/);
    service.discard({ txID: built.tx.txID });
  }
  await msigStep(aAcc, { step: 'submit', action: 'create-node-2', phase: 'schedule' }, 'A submits schedule (#0)');
  await rejects('duplicate proposal refused', () => service.buildMultisig({ signer: bAcc.base58, step: 'submit', action: 'create-node-2', phase: 'schedule' }), /already carries/);
  await rejects('execute refused at 1 of 2 confirmations', () => service.buildMultisig({ signer: aAcc.base58, step: 'execute', proposalId: 0 }), /1\/2 confirmations/);
  await rejects('proposer cannot confirm twice', () => service.buildMultisig({ signer: aAcc.base58, step: 'confirm', proposalId: 0 }), /already confirmed/);
  await msigStep(bAcc, { step: 'confirm', proposalId: 0 }, 'B confirms #0');
  await msigStep(cAcc, { step: 'execute', proposalId: 0 }, 'C executes #0 (Timelock scheduleBatch)');
  let ms = (await service.state()).multisig;
  check('create-node-2 is queued in the Timelock', ms.actions['create-node-2'].state === 'Waiting', ms.actions['create-node-2'].etaUtc);
  await rejects('execute proposal refused before the delay', () => service.buildMultisig({ signer: bAcc.base58, step: 'submit', action: 'create-node-2', phase: 'execute' }), /waiting until/);
  await mineUntil(Date.parse(ms.actions['create-node-2'].etaUtc) / 1000);
  await msigStep(bAcc, { step: 'submit', action: 'create-node-2', phase: 'execute' }, 'B submits execute (#1)');
  await msigStep(cAcc, { step: 'confirm', proposalId: 1 }, 'C confirms #1');
  await msigStep(aAcc, { step: 'execute', proposalId: 1 }, 'A executes #1 (Timelock executeBatch → createSpender)');
  ms = (await service.state()).multisig;
  check('create-node-2: operation Done', ms.actions['create-node-2'].state === 'Done');
  const n2 = ms.spender2;
  check('node 2 at the predicted CREATE2 address runs SyncEngineV3 (initialized 1), owner/ops = node owner, factory = Factory',
    n2.exists && n2.implementation === 'SyncEngineV3' && n2.initializedVersion === 1 && n2.ownerIsNodeOwner && n2.opsIsNodeOwner && n2.factoryIsFactory, `${n2.address} ${n2.version}`);
  report.manifest.spender2 = n2.address;
  const node1 = (await service.state()).spender;
  check('node 1 is unchanged (SyncEngineV3, initialized 3)', node1.implementation === 'SyncEngineV3' && node1.initializedVersion === 3);

  console.log('\n[6] A proposal the service does not recognise cannot be confirmed through it');
  const S = artifacts.SyncNodeMultisig.iface;
  const rogue = S.encodeFunctionData('submit', [toEvm(m.hex41.timelock), 0n, T.encodeFunctionData('updateDelay', [3600])]);
  const rogueTx = await chain.buildTrigger({ ownerHex41: aAcc.hex41, targetHex41: m.hex41.multisig, data: rogue, feeLimit: FEE_LIMIT });
  await chain.broadcastOnce(await walletSign(aAcc, rogueTx));
  for (let i = 0; i < 20 && (await chain.chainStatus(rogueTx.txID)).status !== 'SUCCESS'; i += 1) await sleep(3000);
  ms = (await service.state()).multisig;
  const rogueEntry = ms.proposals.find((p) => !p.recognised);
  check('unrecognised proposal is listed as such', !!rogueEntry && rogueEntry.id === 2);
  await rejects('service refuses to confirm an unrecognised proposal', () => service.buildMultisig({ signer: bAcc.base58, step: 'confirm', proposalId: 2 }), /not a recognised governance call/);

  console.log('\n[7] Funds: TRX and a USDT-like token held by the multisig, moved only by recognised transfer proposals');
  async function sendDirect(acc, tx) {
    await chain.broadcastOnce(await walletSign(acc, tx));
    for (let i = 0; i < 20; i += 1) {
      const s = await chain.chainStatus(tx.txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
      await sleep(3000);
    }
    throw Error('outcome unknown for ' + tx.txID + '; check the chain, do not resend');
  }
  const usdtArt = JSON.parse(fs.readFileSync(path.join(root, 'test/fixtures/TronUsdtLike.evm.json'), 'utf8'));
  const usdtIface = new ethers.Interface(usdtArt.abi);
  const usdtDeploy = await sendDirect(deployerAcc, await chain.buildDeploy({ ownerHex41: deployerAcc.hex41, name: 'TronUsdtLike', abi: usdtArt.abi, bytecode: usdtArt.bytecode.object.replace(/^0x/, ''), parameter: '', feeLimit: FEE_LIMIT }));
  check('USDT-like fixture deployed (transfer returns false, like TRON USDT)', usdtDeploy.status === 'SUCCESS' && !!usdtDeploy.contractHex41);
  const usdt = { symbol: 'USDT', ...normalizeTronAddress(usdtDeploy.contractHex41), decimals: 6 };
  const funds = createGovService({ chain, config, artifacts, ...serviceFiles, broadcastEnabled: true, feeLimit: FEE_LIMIT, tokens: [usdt] });
  const mint = await sendDirect(deployerAcc, await chain.buildTrigger({ ownerHex41: deployerAcc.hex41, targetHex41: usdt.hex41, data: usdtIface.encodeFunctionData('mint', [toEvm(m.hex41.multisig), 1_000_000_000n]), feeLimit: FEE_LIMIT }));
  check('1000 USDT minted to the multisig', mint.status === 'SUCCESS');
  const deposit = await sendDirect(deployerAcc, await tw.transactionBuilder.sendTrx(m.base58.multisig, 50_000_000, deployerAcc.base58));
  check('plain TRX transfer (TransferContract) to the multisig accepted', deposit.status === 'SUCCESS');
  let fs7 = (await funds.state()).multisig;
  check('multisig balances: 50 TRX, 1000 USDT', fs7.balances.TRX === '50' && fs7.balances.USDT === '1000', JSON.stringify(fs7.balances));
  const trxOf = async (acc) => BigInt(await tw.trx.getBalance(acc.base58));
  const usdtOf = async (acc) => BigInt(await chain.view(usdt.hex41, usdtIface, 'balanceOf', [toEvm(acc.hex41)]));
  const transferBody = (asset, to, amount) => ({ step: 'submit', action: 'transfer', transfer: { asset, recipient: to.base58, amount } });

  await rejects('transfer above the multisig balance refused', () => funds.buildMultisig({ signer: aAcc.base58, ...transferBody('TRX', outsiderAcc, '50.000001') }), /less than/);
  await rejects('transfer to the multisig itself refused', () => funds.buildMultisig({ signer: aAcc.base58, ...transferBody('TRX', { base58: m.base58.multisig }, '1') }), /multisig itself/);
  await rejects('unlisted asset refused', () => funds.buildMultisig({ signer: aAcc.base58, ...transferBody('BTT', outsiderAcc, '1') }), /not TRX or a listed token/);
  await rejects('zero amount refused', () => funds.buildMultisig({ signer: aAcc.base58, ...transferBody('TRX', outsiderAcc, '0') }), /Amount/);
  await rejects('more decimals than the asset has refused', () => funds.buildMultisig({ signer: aAcc.base58, ...transferBody('USDT', outsiderAcc, '1.0000001') }), /at most 6 decimals/);
  await rejects('outsider cannot propose a transfer', () => funds.buildMultisig({ signer: outsiderAcc.base58, ...transferBody('TRX', outsiderAcc, '1') }), /Connect wallet A, B or C/);

  const trxId = fs7.proposals.length;
  const outsiderTrx0 = await trxOf(outsiderAcc);
  await msigStep(aAcc, transferBody('TRX', outsiderAcc, '12.5'), `A submits 12.5 TRX → outsider (#${trxId})`, funds);
  await rejects('duplicate open transfer refused', () => funds.buildMultisig({ signer: bAcc.base58, ...transferBody('TRX', outsiderAcc, '12.5') }), /already carries this transfer/);
  await msigStep(bAcc, { step: 'confirm', proposalId: trxId }, `B confirms #${trxId}`, funds);
  await msigStep(cAcc, { step: 'execute', proposalId: trxId }, `C executes #${trxId} (TRX value call)`, funds);
  fs7 = (await funds.state()).multisig;
  check('TRX transfer: recipient +12.5 TRX, multisig 37.5 TRX', (await trxOf(outsiderAcc)) - outsiderTrx0 === 12_500_000n && fs7.balances.TRX === '37.5', fs7.balances.TRX);

  const usdtId = fs7.proposals.length;
  await msigStep(aAcc, transferBody('USDT', outsiderAcc, '250'), `A submits 250 USDT → outsider (#${usdtId})`, funds);
  await rejects('revoke refused for a wallet that has not confirmed', () => funds.buildMultisig({ signer: cAcc.base58, step: 'revoke', proposalId: usdtId }), /has not confirmed/);
  await msigStep(bAcc, { step: 'confirm', proposalId: usdtId }, `B confirms #${usdtId}`, funds);
  await msigStep(bAcc, { step: 'revoke', proposalId: usdtId }, `B revokes #${usdtId}`, funds);
  await rejects('execute refused after the revoke (1 of 2)', () => funds.buildMultisig({ signer: cAcc.base58, step: 'execute', proposalId: usdtId }), /1\/2 confirmations/);
  await msigStep(cAcc, { step: 'confirm', proposalId: usdtId }, `C confirms #${usdtId}`, funds);
  await msigStep(aAcc, { step: 'execute', proposalId: usdtId }, `A executes #${usdtId} (USDT transfer)`, funds);
  fs7 = (await funds.state()).multisig;
  check('USDT transfer (token returns false): recipient 250 USDT, multisig 750 USDT', (await usdtOf(outsiderAcc)) === 250_000_000n && fs7.balances.USDT === '750', fs7.balances.USDT);
  const usdtEntry = (await service.state()).multisig.proposals.find((p) => p.id === usdtId);
  check('a service without USDT listed shows the same proposal as unrecognised', !!usdtEntry && !usdtEntry.recognised);

  const [overA, overB] = [fs7.proposals.length, fs7.proposals.length + 1];
  await msigStep(aAcc, transferBody('USDT', outsiderAcc, '600'), `A submits 600 USDT → outsider (#${overA})`, funds);
  await msigStep(aAcc, transferBody('USDT', ownerAcc, '600'), `A submits 600 USDT → node owner (#${overB})`, funds);
  await msigStep(bAcc, { step: 'confirm', proposalId: overA }, `B confirms #${overA}`, funds);
  await msigStep(bAcc, { step: 'confirm', proposalId: overB }, `B confirms #${overB}`, funds);
  await msigStep(cAcc, { step: 'execute', proposalId: overA }, `C executes #${overA}`, funds);
  await rejects('execute refused when the multisig no longer holds the amount', () => funds.buildMultisig({ signer: cAcc.base58, step: 'execute', proposalId: overB }), /less than 600/);

  const evm = (hex41) => toEvm(hex41);
  const canonical = usdtIface.encodeFunctionData('transfer', [evm(outsiderAcc.hex41), 1_000_000n]);
  const padded = S.encodeFunctionData('submit', [evm(usdt.hex41), 0n, canonical + '00']);
  const paddedTx = await chain.buildTrigger({ ownerHex41: aAcc.hex41, targetHex41: m.hex41.multisig, data: padded, feeLimit: FEE_LIMIT });
  check('a transfer with one trailing byte can be submitted directly', (await sendDirect(aAcc, paddedTx)).status === 'SUCCESS');
  const paddedId = (await funds.state()).multisig.proposals.length - 1;
  const paddedEntry = (await funds.state()).multisig.proposals.find((p) => p.id === paddedId);
  check('…but the service lists it as unrecognised', !!paddedEntry && !paddedEntry.recognised);
  await rejects('service refuses to confirm the padded transfer', () => funds.buildMultisig({ signer: bAcc.base58, step: 'confirm', proposalId: paddedId }), /not a recognised governance call or transfer/);
  report.result = 'PASS';
  console.log('\nTRE governance rehearsal PASS');
} catch (e) {
  report.result = 'FAIL';
  report.error = e?.message ?? String(e);
  console.error('\nSTOPPED: ' + report.error);
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(cache, { recursive: true });
  fs.writeFileSync(files.report, JSON.stringify(report, null, 2) + '\n');
}
