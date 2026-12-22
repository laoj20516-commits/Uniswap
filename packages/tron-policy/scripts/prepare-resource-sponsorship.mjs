// Resource sponsorship for the policy owner's two wallet transactions (USDT approve, permitAndActivate).
// plan    read-only; mainnet or Nile.
// build   unsigned sponsor transactions (create owner account, delegate ENERGY/BANDWIDTH); Nile only.
// reclaim unsigned undelegate transactions for what the sponsor delegated to the owner; Nile only.
// Never reads private keys and never broadcasts. TRONGRID_API_KEY is optional and never printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Interface } from 'ethers';
import { TronWeb } from 'tronweb';
import { normalizeAccountResources, planSponsorship, serializePlan, txBandwidth, withMargin } from './resource-sponsorship-core.mjs';

const MAINNET = 728126428;
const NILE = 3448148188;
const HOSTS = { [MAINNET]: 'https://api.trongrid.io', [NILE]: 'https://nile.trongrid.io' };
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [configFile, mode] = process.argv.slice(2);
if (!configFile || !['plan', 'build', 'reclaim'].includes(mode)) fail('Usage: node scripts/prepare-resource-sponsorship.mjs <config.json> plan|build|reclaim');
const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
const chainId = config.chainId;
const host = HOSTS[chainId];
if (!host) fail('chainId must be TRON mainnet or Nile');
if (mode !== 'plan' && chainId !== NILE) fail('build/reclaim are Nile only; mainnet stays NOT APPROVED');

const sponsor = config.sponsor;
const owner = config.policy?.owner;
const token = config.policy?.token;
for (const [name, value] of [['sponsor', sponsor], ['policy.owner', owner], ['policy.token', token], ['permit2', config.permit2]]) {
  if (!TronWeb.isAddress(value)) fail(`Set a real ${name} address in config`);
}
if (sponsor === owner) fail('Sponsor and owner must differ');
const budget = BigInt(config.policy.lifetimeBudget);
const margin = config.resourceBudget?.marginPercent ?? 20;
const activationEnergy = config.resourceBudget?.activationEnergy;
const activationMeasured = Number.isSafeInteger(activationEnergy) && activationEnergy > 0;

const headers = { 'content-type': 'application/json' };
if (process.env.TRONGRID_API_KEY) headers['TRON-PRO-API-KEY'] = process.env.TRONGRID_API_KEY;
// Keyless TronGrid answers bursts with HTTP 429; space requests out instead of retrying.
const requestGapMs = process.env.TRONGRID_API_KEY ? 0 : 1000;
let lastRequestAt = 0;
async function post(endpoint, body) {
  const wait = lastRequestAt + requestGapMs - Date.now();
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
  const r = await fetch(`${host}/${endpoint}`, { method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (r.status === 429) throw Error(`${endpoint}: rate limited by TronGrid (HTTP 429); set TRONGRID_API_KEY or retry later`);
  if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
  return r.json();
}
const hex20 = (a) => TronWeb.address.toHex(a).slice(2).padStart(64, '0');
const unsignedOut = (name, tx) => {
  if (!tx?.raw_data || tx.signature?.length) throw Error(`${name}: node did not return an unsigned transaction: ${JSON.stringify(tx).slice(0, 300)}`);
  const file = path.join(root, `unsigned-sponsor-${name}.json`);
  fs.writeFileSync(file, JSON.stringify(tx, null, 2));
  return file;
};

async function assertNetwork() {
  const genesis = await post('wallet/getblockbynum', { num: 0 });
  const actual = typeof genesis.blockID === 'string' ? parseInt(genesis.blockID.slice(-8), 16) : null;
  if (actual !== chainId) throw Error(`Node genesis chain ${actual} does not match config chainId ${chainId}`);
}

// Raw size depends only on field lengths, so a same-shape call built for the sponsor measures it.
// The template is discarded: never signed, never written.
async function approveTemplateBytes() {
  const parameter = hex20(config.permit2) + budget.toString(16).padStart(64, '0');
  const template = await post('wallet/triggersmartcontract', { owner_address: sponsor, contract_address: token, function_selector: 'approve(address,uint256)', parameter, fee_limit: config.feeLimit ?? 1_000_000_000, call_value: 0, visible: true });
  if (!template.transaction?.raw_data_hex) throw Error('Cannot measure transaction size');
  return template.transaction.raw_data_hex.length / 2;
}

async function approveNeeds() {
  const allowance = await post('wallet/triggerconstantcontract', { owner_address: owner, contract_address: token, function_selector: 'allowance(address,address)', parameter: hex20(owner) + hex20(config.permit2), visible: true });
  const current = allowance.constant_result?.[0] ? BigInt('0x' + allowance.constant_result[0]) : null;
  if (current === null) throw Error('Cannot read current allowance');
  if (current === budget) return { required: false, current, energy: 0n, bandwidth: 0n };
  if (current !== 0n) throw Error('Owner has a different nonzero allowance; the client requires an explicit reset first');
  const parameter = hex20(config.permit2) + budget.toString(16).padStart(64, '0');
  const est = await post('wallet/estimateenergy', { owner_address: owner, contract_address: token, function_selector: 'approve(address,uint256)', parameter, visible: true });
  let energy = Number.isSafeInteger(est.energy_required) ? BigInt(est.energy_required) : null;
  if (energy === null) {
    const sim = await post('wallet/triggerconstantcontract', { owner_address: owner, contract_address: token, function_selector: 'approve(address,uint256)', parameter, visible: true });
    if (!sim.result?.result || !Number.isSafeInteger(sim.energy_used)) throw Error('Cannot estimate approve energy');
    energy = BigInt(sim.energy_used);
  }
  const rawBytes = await approveTemplateBytes();
  return { required: true, current, energy, bandwidth: txBandwidth(rawBytes), rawBytes };
}

function activationBandwidth(approveRawBytes) {
  const abi = JSON.parse(fs.readFileSync(path.join(root, 'build-tvm', 'Permit2PolicySpender.json'), 'utf8')).abi;
  const data = new Interface(abi).encodeFunctionData('permitAndActivate', [
    '0x' + '00'.repeat(32),
    [['0x' + '00'.repeat(20), budget, 0, 0], '0x' + '00'.repeat(20), 0],
    '0x' + '00'.repeat(65),
  ]);
  const approveDataBytes = 4 + 32 * 2;
  const activationDataBytes = (data.length - 2) / 2;
  return txBandwidth(approveRawBytes - approveDataBytes + activationDataBytes);
}

async function plan() {
  await assertNetwork();
  const ownerAccount = await post('wallet/getaccount', { address: owner, visible: true });
  const ownerExists = typeof ownerAccount.address === 'string';
  const ownerResources = ownerExists ? normalizeAccountResources(await post('wallet/getaccountresource', { address: owner, visible: true })) : null;
  const totals = normalizeAccountResources(await post('wallet/getaccountresource', { address: sponsor, visible: true }));
  if (!totals || (ownerExists && !ownerResources)) throw Error('Malformed account resource response');
  const capacity = {};
  for (const [key, type] of [['energy', 1], ['bandwidth', 0]]) {
    const r = await post('wallet/getcandelegatedmaxsize', { owner_address: sponsor, type, visible: true });
    capacity[key] = Number.isSafeInteger(r.max_size ?? 0) ? r.max_size ?? 0 : 0;
  }
  const approve = await approveNeeds();
  const sizeSource = approve.rawBytes ?? (await approveTemplateBytes());
  const needsRaw = {
    energy: approve.energy + (activationMeasured ? BigInt(activationEnergy) : 0n),
    bandwidth: approve.bandwidth + activationBandwidth(sizeSource),
  };
  const needs = { energy: withMargin(needsRaw.energy, margin), bandwidth: withMargin(needsRaw.bandwidth, margin) };
  const result = planSponsorship({ ownerExists, ownerResources, totals, needs, sponsorCapacitySun: capacity });
  if (!result) throw Error('Could not compute sponsorship plan');
  return {
    network: chainId === MAINNET ? 'mainnet' : 'nile',
    sponsor,
    owner,
    approve: { required: approve.required, currentAllowance: approve.current, energy: approve.energy, bandwidth: approve.bandwidth },
    activation: { energy: activationMeasured ? BigInt(activationEnergy) : null, energyMeasured: activationMeasured, bandwidth: activationBandwidth(sizeSource) },
    marginPercent: margin,
    needs,
    sponsorCapacitySun: capacity,
    ...result,
    complete: activationMeasured,
  };
}

async function build() {
  const p = await plan();
  if (!p.complete) throw Error('Set resourceBudget.activationEnergy from a measured Nile activation before building');
  if (!p.sponsorCanCover) throw Error('Sponsor has not staked enough delegatable ENERGY/BANDWIDTH: ' + JSON.stringify(serializePlan(p.sponsorCapacitySun)));
  const files = [];
  if (p.createOwnerAccount) files.push(unsignedOut('create-account', await post('wallet/createaccount', { owner_address: sponsor, account_address: owner, visible: true })));
  if (p.delegateEnergySun > 0n) files.push(unsignedOut('delegate-energy', await post('wallet/delegateresource', { owner_address: sponsor, receiver_address: owner, balance: Number(p.delegateEnergySun), resource: 'ENERGY', lock: false, visible: true })));
  if (p.delegateBandwidthSun > 0n) files.push(unsignedOut('delegate-bandwidth', await post('wallet/delegateresource', { owner_address: sponsor, receiver_address: owner, balance: Number(p.delegateBandwidthSun), resource: 'BANDWIDTH', lock: false, visible: true })));
  fs.writeFileSync(path.join(root, 'unsigned-sponsor-plan.json'), JSON.stringify(serializePlan(p), null, 2));
  return { plan: p, files };
}

async function reclaim() {
  await assertNetwork();
  const r = await post('wallet/getdelegatedresourcev2', { fromAddress: sponsor, toAddress: owner, visible: true });
  const files = [];
  const now = Date.now();
  for (const d of r.delegatedResource ?? []) {
    for (const [resource, amountKey, expiryKey] of [['ENERGY', 'frozen_balance_for_energy', 'expire_time_for_energy'], ['BANDWIDTH', 'frozen_balance_for_bandwidth', 'expire_time_for_bandwidth']]) {
      const amount = d[amountKey] ?? 0;
      if (!Number.isSafeInteger(amount) || amount <= 0) continue;
      if ((d[expiryKey] ?? 0) > now) throw Error(`${resource} delegation is locked until ${new Date(d[expiryKey]).toISOString()}`);
      files.push(unsignedOut(`undelegate-${resource.toLowerCase()}`, await post('wallet/undelegateresource', { owner_address: sponsor, receiver_address: owner, balance: amount, resource, visible: true })));
    }
  }
  return { files };
}

const run = { plan, build, reclaim }[mode];
run()
  .then((out) => console.log(JSON.stringify(serializePlan(out), null, 2)))
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
