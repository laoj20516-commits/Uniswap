// One-time Stake 2.0 pool init for the resource provider R (same key as Nile relayer by default).
// freezeBalanceV2 ENERGY and/or BANDWIDTH; does NOT run on every approve.
// Loopback Nile only. Never prints the private key.
//
//   node scripts/nile-resource-sponsor-init.mjs --dry-run
//   node scripts/nile-resource-sponsor-init.mjs --execute [--energy-trx 50] [--bandwidth-trx 20]
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { NILE } from './gov-core.mjs';
import { NILE_HOST, createChain, readEnvValue, root } from './chain.mjs';
import { DELEGATE_TYPE, canDelegateMaxFromResponse, classifyTronBroadcast } from './resource-sponsor-core.mjs';
import { openSponsorStore } from './resource-sponsor-store.mjs';

const require = createRequire(import.meta.url);
const { TronWeb } = require('tronweb');
const { normalizeTronAddress } = require('./tron-address.cjs');

const ENV_FILE = path.resolve(root, '..', 'tron-policy', '.env');
const SPONSOR_DB_FILE = path.join(root, 'cache', 'nile-resource-sponsor.sqlite');
const argv = process.argv.slice(2);
let execute = false;
let energyTrx = 50;
let bandwidthTrx = 20;
try {
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--execute') execute = true;
    else if (argv[i] === '--dry-run') execute = false;
    else if (argv[i] === '--energy-trx' && argv[i + 1]) energyTrx = Number(argv[(i += 1)]);
    else if (argv[i] === '--bandwidth-trx' && argv[i + 1]) bandwidthTrx = Number(argv[(i += 1)]);
    else throw Error('Unknown argument ' + argv[i]);
  }
  if (!Number.isFinite(energyTrx) || energyTrx < 0) throw Error('--energy-trx must be >= 0');
  if (!Number.isFinite(bandwidthTrx) || bandwidthTrx < 0) throw Error('--bandwidth-trx must be >= 0');
} catch (e) {
  console.error('REFUSED: ' + e.message);
  process.exit(2);
}

const apiKey = readEnvValue(ENV_FILE, 'TRONGRID_API_KEY');
const headers = apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {};
const key = readEnvValue(ENV_FILE, 'NILE_DEPLOYER_PRIVATE_KEY') ?? '';
if (!/^[0-9a-fA-F]{64}$/.test(key)) {
  console.error('REFUSED: NILE_DEPLOYER_PRIVATE_KEY in ../tron-policy/.env must be 64 hex characters');
  process.exit(2);
}

const provider = normalizeTronAddress(TronWeb.address.fromPrivateKey(key));
const signer = new TronWeb({ fullHost: NILE_HOST, headers, privateKey: key });
const chain = createChain({ host: NILE_HOST, expectedChainId: NILE.chainId, headers });
await chain.assertChain();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFinal(txID) {
  for (let i = 0; i < 40; i += 1) {
    const s = await chain.chainStatus(txID);
    if (s.status === 'SUCCESS' || s.status === 'FAILED') return s;
    await sleep(3000);
  }
  return { status: 'UNKNOWN' };
}

const store = openSponsorStore({ file: SPONSOR_DB_FILE });

/** Refuse a new freeze while any prior FREEZE (or other provider tx) is still unresolved — resolve by txID first. */
function refuseIfUnresolved() {
  const open = store.listUnresolvedOperations().filter((o) => o.kind === 'FREEZE' || o.kind === 'DELEGATE' || o.kind === 'UNDELEGATE');
  if (!open.length) return;
  console.error(JSON.stringify({
    refused: true,
    reason: 'unresolved provider transactions must be resolved by their recorded txID before staking again',
    unresolved: open.map((o) => ({ kind: o.kind, resource: o.resource, txID: o.txID, broadcastState: o.broadcastState, chainState: o.chainState })),
  }, null, 2));
  store.close();
  process.exit(2);
}

async function freeze(resource, trx) {
  if (trx <= 0) return null;
  const sun = Math.round(trx * 1e6);
  const unsigned = await signer.transactionBuilder.freezeBalanceV2(sun, resource, provider.base58);
  if (!execute) {
    return { resource, sun, dryRun: true, txID: unsigned?.txID ?? null };
  }
  const signed = await signer.trx.sign(unsigned);
  // Persist before broadcast (same rule as every other R transaction).
  const op = store.insertOperation({
    kind: 'FREEZE',
    resource,
    expected: { providerHex41: provider.hex41, resource, balanceSun: String(sun) },
    unsignedTx: unsigned,
    signedTx: signed,
    txID: signed.txID,
    expirationMs: Number(signed.raw_data?.expiration ?? 0) || null,
    broadcastState: 'BROADCASTING',
  });
  console.log(JSON.stringify({ resource, sun, txID: signed.txID, operationId: op.operationId, status: 'BROADCASTING' }));
  const c = classifyTronBroadcast(await chain.broadcastOnce(signed));
  store.updateOperation(op.operationId, { broadcastState: c.state, error: c.message }, { fromBroadcast: ['BROADCASTING'] });
  if (c.state === 'REJECTED') {
    const out = { resource, sun, txID: signed.txID, status: 'REFUSED', message: c.message };
    console.log(JSON.stringify(out));
    return out;
  }
  const receipt = await waitFinal(signed.txID);
  if (receipt.status === 'SUCCESS' || receipt.status === 'FAILED') {
    store.updateOperation(op.operationId, {
      chainState: receipt.status, broadcastState: 'SUBMITTED',
      blockNumber: receipt.blockNumber ?? null,
      fees: { feeSun: String(receipt.feeSun ?? 0), energyUsageTotal: String(receipt.energy ?? 0) },
    }, { fromChain: ['NONE', 'PENDING', 'NOT_FOUND'] });
  } else {
    store.updateOperation(op.operationId, { chainState: 'NOT_FOUND' });
  }
  const out = { resource, sun, txID: signed.txID, status: receipt.status, energy: receipt.energy, feeSun: receipt.feeSun };
  console.log(JSON.stringify(out));
  return out;
}

const account = await chain.getAccount(provider.hex41);
const balanceSun = BigInt(account?.balance ?? 0);
const canEBefore = canDelegateMaxFromResponse(
  await chain.http('wallet/getcandelegatedmaxsize', { owner_address: provider.hex41, type: DELEGATE_TYPE.ENERGY, visible: false }),
);
const canBBefore = canDelegateMaxFromResponse(
  await chain.http('wallet/getcandelegatedmaxsize', { owner_address: provider.hex41, type: DELEGATE_TYPE.BANDWIDTH, visible: false }),
);

// Total*Weight is in whole TRX, so points per staked TRX = Total*Limit / Total*Weight.
const res = await chain.http('wallet/getaccountresource', { address: provider.hex41, visible: false });
const perTrx = (limit, weight) => (Number(weight) > 0 ? Number(limit) / Number(weight) : 0);
const energyPerTrx = perTrx(res?.TotalEnergyLimit, res?.TotalEnergyWeight);
const netPerTrx = perTrx(res?.TotalNetLimit, res?.TotalNetWeight);

console.log(JSON.stringify({
  mode: execute ? 'execute' : 'dry-run',
  provider: provider.base58,
  liquidTrx: Number(balanceSun) / 1e6,
  canDelegateEnergySunBefore: canEBefore.toString(),
  canDelegateBandwidthSunBefore: canBBefore.toString(),
  plan: { energyTrx, bandwidthTrx },
  estimate: {
    energyPerTrx: Number(energyPerTrx.toFixed(3)),
    bandwidthPerTrx: Number(netPerTrx.toFixed(4)),
    energyFromPlan: Math.floor(energyTrx * energyPerTrx),
    bandwidthFromPlan: Math.floor(bandwidthTrx * netPerTrx),
  },
  note: 'Stake 2.0 pool init only. Liquid TRX ≠ delegatable resources until freezeBalanceV2 confirms.',
}, null, 2));

const totalStakeSun = BigInt(Math.round(energyTrx * 1e6)) + BigInt(Math.round(bandwidthTrx * 1e6));
const FEE_HEADROOM_SUN = 5_000_000n;
if (execute && balanceSun < totalStakeSun + FEE_HEADROOM_SUN) {
  console.error(`REFUSED: liquid ${Number(balanceSun) / 1e6} TRX < stake ${Number(totalStakeSun) / 1e6} TRX + ${Number(FEE_HEADROOM_SUN) / 1e6} TRX headroom`);
  store.close();
  process.exit(2);
}

if (execute) refuseIfUnresolved();

// Not idempotent: each run adds stake. Stop after the first non-SUCCESS so an UNKNOWN is resolved by txID first.
const results = [];
for (const [resource, trx] of [['ENERGY', energyTrx], ['BANDWIDTH', bandwidthTrx]]) {
  const r = await freeze(resource, trx);
  results.push(r);
  if (execute && r && r.status !== 'SUCCESS') break;
}
store.close();

const canEAfter = canDelegateMaxFromResponse(
  await chain.http('wallet/getcandelegatedmaxsize', { owner_address: provider.hex41, type: DELEGATE_TYPE.ENERGY, visible: false }),
);
const canBAfter = canDelegateMaxFromResponse(
  await chain.http('wallet/getcandelegatedmaxsize', { owner_address: provider.hex41, type: DELEGATE_TYPE.BANDWIDTH, visible: false }),
);

console.log(JSON.stringify({
  freezes: results.filter(Boolean),
  canDelegateEnergySunAfter: canEAfter.toString(),
  canDelegateBandwidthSunAfter: canBAfter.toString(),
}, null, 2));

if (!execute) {
  console.error('dry-run only; re-run with --execute to stake. Mainnet is NOT APPROVED.');
  process.exit(0);
}
if (results.some((r) => r && r.status && r.status !== 'SUCCESS')) {
  console.error('REFUSED: one or more freeze transactions did not succeed');
  process.exit(1);
}
