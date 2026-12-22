// First Nile sync rehearsal: V (= TEST token holder / deployer) approve(Proxy, 1e6) then Proxy.sync(token, 1e6).
// Verifies solidified SUCCESS, Transfer(V,C,1e6), Proxy Synced(V,token,C,1e6), balances, remaining allowance.
// Preflight by default; --execute sends approve then sync (one broadcast each, crash-safe state).
//
//   node scripts/nile-sync-rehearsal.mjs
//   node scripts/nile-sync-rehearsal.mjs --execute
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIBLING = path.resolve(root, '..', 'sync-node-tron');
const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const AMOUNT = 1_000_000n; // 1 TEST-USDT (6 decimals)
const CHECKPOINT = {
  height: 72339934,
  blockId: '00000000044fd1de74d6238501208c69de9fca9cb80414177066430ce2585941',
};
const TRANSFER_TOPIC = 'ddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const SYNCED_TOPIC = '1666d9973b96e8c8130bf5d0440185579b435a8d147d235bee95d0054682a7d8';

const { ethers } = require(path.join(SIBLING, 'node_modules', 'ethers'));
const { TronWeb } = require(path.join(SIBLING, 'node_modules', 'tronweb'));
const { normalizeTronAddress } = require(path.join(SIBLING, 'scripts', 'tron-address.cjs'));
const { NILE_HOST, createChain, readEnvValue } = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'chain.mjs')).href);
const { NILE } = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'gov-core.mjs')).href);
const { NILE_GENESIS_BLOCK_ID, verifyNileNetwork, solidHead } = await import(
  pathToFileURL(path.join(SIBLING, 'scripts', 'v33-network.mjs')).href
);
const { clearPendingDeploy, persistPendingDeploy, resumePendingDeploy, writeJsonAtomic } = await import(
  pathToFileURL(path.join(SIBLING, 'scripts', 'v33-deploy-resume.mjs')).href
);
const { acquireRunLock, writeJsonExclusive } = await import(pathToFileURL(path.join(SIBLING, 'scripts', 'v33-run-lock.mjs')).href);

const execute = process.argv.includes('--execute');
if (process.argv.slice(2).some((a) => a !== '--execute')) {
  console.error('REFUSED: only optional --execute is allowed');
  process.exit(2);
}

const TRC20 = new ethers.Interface([
  'function approve(address spender, uint256 amount) returns (bool)',
  'function allowance(address owner, address spender) view returns (uint256)',
  'function balanceOf(address account) view returns (uint256)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
]);
const SYNC = new ethers.Interface(['function sync(address token, uint256 amount)']);
const toEvm = (hex41) => '0x' + hex41.slice(2);
const topicAddr = (hex41) => '0x' + '0'.repeat(24) + hex41.slice(2);
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const lockFile = path.join(root, 'cache', 'nile-proxy-sync-rehearsal.lock');
const resultFile = path.join(root, 'cache', 'nile-proxy-sync-rehearsal.local.json');
const FEE_LIMIT = 50_000_000; // 50 TRX cap for each short call

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFinal(chain, txID) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const s = await chain.chainStatus(txID);
      if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    } catch {
      /* busy */
    }
    await sleep(3000);
  }
  return null;
}

async function waitSolidSuccess(chain, txID) {
  for (let i = 0; i < 60; i += 1) {
    const tx = await chain.http('walletsolidity/gettransactionbyid', { value: txID });
    const info = tx?.txID ? await chain.http('walletsolidity/gettransactioninfobyid', { value: txID }) : null;
    if (info?.id) {
      const head = await solidHead(chain);
      const failed = info.result === 'FAILED' || (info.receipt?.result && info.receipt.result !== 'SUCCESS');
      if (failed) throw Error(`solidified ${txID} FAILED (${info.receipt?.result ?? info.result})`);
      if (Number.isSafeInteger(info.blockNumber) && info.blockNumber <= head.height) {
        return { info, tx, solidHeight: head.height };
      }
    }
    await sleep(3000);
  }
  return null;
}

function decodeLogs(info) {
  return (info?.log ?? []).map((l) => ({
    emitter: ('41' + String(l.address ?? '').toLowerCase()).toLowerCase(),
    topics: (l.topics ?? []).map((t) => String(t).toLowerCase().replace(/^0x/, '')),
    data: String(l.data ?? '').toLowerCase().replace(/^0x/, ''),
  }));
}

async function sendTrigger({ chain, key, headers, stateKey, ownerHex41, targetHex41, data, label }) {
  const stepFile = path.join(root, 'cache', `nile-proxy-sync-${stateKey}-state.json`);
  let pending = fs.existsSync(stepFile) ? readJson(stepFile) : null;
  if (pending) {
    console.log(`note  resuming ${label} ${pending.txID}`);
    pending = await resumePendingDeploy(chain, stepFile, pending);
  }
  if (!pending) {
    const buildHead = await chain.latestBlock();
    const tx = await chain.buildTrigger({ ownerHex41, targetHex41, data, feeLimit: FEE_LIMIT });
    pending = persistPendingDeploy(stepFile, {
      step: stateKey,
      label,
      buildHeadBlock: buildHead.number,
      txID: tx.txID,
      expiration: tx.raw_data.expiration,
      feeLimit: FEE_LIMIT,
      unsignedTx: tx,
      recordedAt: new Date().toISOString(),
    });
    const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
    const signed = await signer.trx.sign(structuredClone(tx));
    if (signed.txID !== tx.txID || signed.raw_data_hex !== tx.raw_data_hex) throw Error(`${label}: signed tx mismatch; not sent`);
    const sent = await chain.broadcastOnce(signed);
    writeJsonAtomic(stepFile, {
      ...pending,
      broadcast: { result: sent.result, code: sent.code ?? null, message: sent.message ?? sent.error ?? null, at: new Date().toISOString() },
    });
    if (sent.result === false) throw Error(`${label} refused (${sent.code}): ${sent.message}; txID kept`);
    console.log(sent.result === true ? `sent  ${label} ${tx.txID}` : `note  ${label} broadcast unknown; querying ${tx.txID}`);
  }
  const r = await waitFinal(chain, pending.txID);
  if (!r) throw Error(`${label} ${pending.txID} outcome unknown; do not resend`);
  check(`${label} SUCCESS (full node)`, r.status === 'SUCCESS', `${pending.txID} block ${r.blockNumber} energy ${r.energy} fee ${r.feeSun / 1e6} TRX`);
  const solid = await waitSolidSuccess(chain, pending.txID);
  if (!solid) throw Error(`${label} ${pending.txID} not solidified yet; re-run later, do not resend`);
  check(`${label} solidified SUCCESS`, true, `block ${solid.info.blockNumber} ≤ solid head ${solid.solidHeight}`);
  clearPendingDeploy(stepFile, 'done');
  return { txID: pending.txID, receipt: r, solid };
}

let releaseLock = null;
try {
  console.log('TEST TOKEN sync rehearsal — 1 TEST-USDT (1000000 units). Not real USDT.');
  if (fs.existsSync(resultFile)) throw Error(`${path.basename(resultFile)} already exists; rehearsal already recorded`);

  const proxyMan = readJson(path.join(root, 'nile-proxy-proxy-manifest.local.json'));
  const engineMan = readJson(path.join(root, 'nile-proxy-engine-manifest.local.json'));
  const vaultMan = readJson(path.join(SIBLING, 'nile-v33-vault-manifest.local.json'));
  const V = normalizeTronAddress(proxyMan.base58.deployer);
  const proxy = normalizeTronAddress(proxyMan.base58.proxy);
  const token = normalizeTronAddress(proxyMan.base58.token);
  const C = normalizeTronAddress(proxyMan.base58.ops);
  const engine = normalizeTronAddress(proxyMan.base58.engine);
  check('proxy manifest ops = vault C', C.base58 === vaultMan.base58.vault && C.base58 === engineMan.base58.ops, C.base58);
  check('proxy implementation = engine', proxyMan.base58.engine === engineMan.base58.engine, engine.base58);

  const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(key)) throw Error('NILE_DEPLOYER_PRIVATE_KEY missing/invalid');
  const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
  const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
  const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers, errors: SYNC });
  const deployer = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
  check('V is the TEST token holder / deployer', deployer.hex41 === V.hex41, deployer.base58);

  check('node is Nile', (await chain.assertChain()) === NILE.chainId, String(NILE.chainId));
  const network = await verifyNileNetwork(chain, { checkpoint: CHECKPOINT });
  check('solid genesis pinned', network.genesisBlockId === NILE_GENESIS_BLOCK_ID, network.genesisBlockId);

  const symbol = await chain.view(token.hex41, TRC20, 'symbol');
  const decimals = Number(await chain.view(token.hex41, TRC20, 'decimals'));
  check('token is TEST-USDT / 6 decimals', symbol === 'TEST-USDT' && decimals === 6, `${symbol}/${decimals}`);
  const balV0 = BigInt(await chain.view(token.hex41, TRC20, 'balanceOf', [toEvm(V.hex41)]));
  const balC0 = BigInt(await chain.view(token.hex41, TRC20, 'balanceOf', [toEvm(C.hex41)]));
  check('V holds ≥ 1 TEST-USDT', balV0 >= AMOUNT, balV0.toString(10));
  console.log(`note  V=${V.base58} Proxy=${proxy.base58} C=${C.base58}`);
  console.log(`note  balances before: V=${balV0} C=${balC0}; will approve exactly ${AMOUNT} then sync(${AMOUNT})`);

  const approveData = TRC20.encodeFunctionData('approve', [toEvm(proxy.hex41), AMOUNT]);
  const syncData = SYNC.encodeFunctionData('sync', [toEvm(token.hex41), AMOUNT]);
  const approveSim = await chain.simulate(V.hex41, token.hex41, TRC20, 'approve', [toEvm(proxy.hex41), AMOUNT]);
  check('approve(Proxy, 1000000) simulates OK', approveSim.ok, approveSim.ok ? null : approveSim.reason);
  // sync simulation needs allowance; after a constant approve it may not persist — only check calldata shape here
  check('sync calldata is sync(address,uint256) 68 bytes selector+args', syncData.length === 2 + 68 * 2, syncData);

  if (!execute) {
    console.log('\nPreflight PASS. Nothing was sent. Re-run with --execute to approve then sync 1 TEST-USDT.');
  } else {
    releaseLock = acquireRunLock(lockFile);

    const approve = await sendTrigger({
      chain,
      key,
      headers,
      stateKey: 'approve',
      ownerHex41: V.hex41,
      targetHex41: token.hex41,
      data: approveData,
      label: 'approve(Proxy,1000000)',
    });
    const allowanceAfterApprove = BigInt(await chain.view(token.hex41, TRC20, 'allowance', [toEvm(V.hex41), toEvm(proxy.hex41)]));
    check('allowance(V,Proxy) = 1000000 after approve', allowanceAfterApprove === AMOUNT, allowanceAfterApprove.toString(10));

    const sync = await sendTrigger({
      chain,
      key,
      headers,
      stateKey: 'sync',
      ownerHex41: V.hex41,
      targetHex41: proxy.hex41,
      data: syncData,
      label: 'Proxy.sync(token,1000000)',
    });

    const balV1 = BigInt(await chain.view(token.hex41, TRC20, 'balanceOf', [toEvm(V.hex41)]));
    const balC1 = BigInt(await chain.view(token.hex41, TRC20, 'balanceOf', [toEvm(C.hex41)]));
    const allowanceLeft = BigInt(await chain.view(token.hex41, TRC20, 'allowance', [toEvm(V.hex41), toEvm(proxy.hex41)]));
    check('V balance decreased by exactly 1000000', balV0 - balV1 === AMOUNT, `${balV0} → ${balV1}`);
    check('C balance increased by exactly 1000000', balC1 - balC0 === AMOUNT, `${balC0} → ${balC1}`);
    check('remaining allowance(V,Proxy) = 0', allowanceLeft === 0n, allowanceLeft.toString(10));

    const logs = decodeLogs(sync.solid.info);
    const transfers = logs.filter(
      (l) =>
        l.emitter === token.hex41 &&
        l.topics[0] === TRANSFER_TOPIC &&
        l.topics[1] === topicAddr(V.hex41).slice(2) &&
        l.topics[2] === topicAddr(C.hex41).slice(2),
    );
    check('exactly one Transfer(V,C,1000000) from token', transfers.length === 1 && BigInt('0x' + transfers[0].data) === AMOUNT, `found ${transfers.length}`);

    const synced = logs.filter(
      (l) =>
        l.emitter === proxy.hex41 &&
        l.topics[0] === SYNCED_TOPIC &&
        l.topics[1] === topicAddr(V.hex41).slice(2) &&
        l.topics[2] === topicAddr(token.hex41).slice(2) &&
        l.topics[3] === topicAddr(C.hex41).slice(2),
    );
    check('exactly one Synced(V,token,C,1000000) from Proxy', synced.length === 1 && BigInt('0x' + synced[0].data) === AMOUNT, `found ${synced.length}`);
    check('no Synced from Engine address', !logs.some((l) => l.emitter === engine.hex41 && l.topics[0] === SYNCED_TOPIC));

    // owner_address / contract on the sync tx
    const syncTx = sync.solid.tx;
    const c0 = syncTx.raw_data?.contract?.[0];
    const val = c0?.parameter?.value ?? {};
    check('sync tx owner_address = V', String(val.owner_address).toLowerCase() === V.hex41, val.owner_address);
    check('sync tx contract_address = Proxy', String(val.contract_address).toLowerCase() === proxy.hex41, val.contract_address);
    check('sync tx data = sync(token,1000000)', ('0x' + String(val.data ?? '').toLowerCase()) === syncData.toLowerCase());

    writeJsonExclusive(resultFile, {
      network: 'nile',
      rehearsal: '1 TEST-USDT via NodeProxy',
      amount: AMOUNT.toString(10),
      V: V.base58,
      proxy: proxy.base58,
      token: token.base58,
      C: C.base58,
      engine: engine.base58,
      approve: { txID: approve.txID, blockNumber: approve.solid.info.blockNumber, feeSun: approve.receipt.feeSun },
      sync: { txID: sync.txID, blockNumber: sync.solid.info.blockNumber, feeSun: sync.receipt.feeSun, solidHeightAtCheck: sync.solid.solidHeight },
      balances: { before: { V: balV0.toString(10), C: balC0.toString(10) }, after: { V: balV1.toString(10), C: balC1.toString(10) } },
      allowanceAfterSync: allowanceLeft.toString(10),
      checks,
      writtenAt: new Date().toISOString(),
      warning: 'TEST token rehearsal only. Not USDT compatibility evidence.',
    });
    console.log(`\nSync rehearsal PASS. Evidence: ${path.relative(root, resultFile)}`);
    console.log(`  approve  ${approve.txID}`);
    console.log(`  sync     ${sync.txID}`);
    console.log(`  moved    1000000 TEST-USDT units V → C`);
  }
} catch (e) {
  console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
  process.exitCode = 1;
} finally {
  releaseLock?.();
}
