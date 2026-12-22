// Read-only B1 design check: can an OP key sign V's Proxy.sync via a dedicated Active Permission?
// Never signs with any real key, never broadcasts, reads no .env. Uses one ephemeral in-memory key only to
// prove what the node does with an OP signature *today* (before any permission update).
//
//   node scripts/nile-op-permission-readonly.mjs [--op T...] [--cosigner T...]
// Without --op / --cosigner, ephemeral SIMULATION-ONLY addresses are used for the proposal; they must never
// be placed in a real AccountPermissionUpdate.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIBLING = path.resolve(root, '..', 'sync-node-tron');
const { ethers } = require(path.join(SIBLING, 'node_modules', 'ethers'));
const { normalizeTronAddress } = require(path.join(SIBLING, 'scripts', 'tron-address.cjs'));

const NILE_HOST = 'https://nile.trongrid.io';
const NILE_GENESIS_BLOCK_ID = '0000000000000000d698d4192c56cb6be724a558448e2684802de4d6cd8690dc';
const TRIGGER_SMART_CONTRACT = 31;
const AMOUNT = 1_000_000n;

/** Active permission `operations` bitmap: contract type t -> byte t>>3, bit t&7 (java-tron Permission check). */
export function operationsFor(types) {
  const bytes = new Uint8Array(32);
  for (const t of types) {
    if (!Number.isInteger(t) || t < 0 || t > 255) throw Error('invalid contract type ' + t);
    bytes[t >> 3] |= 1 << (t & 7);
  }
  return Buffer.from(bytes).toString('hex');
}
export function operationsAllow(opsHex, type) {
  const b = Buffer.from(opsHex, 'hex');
  return b.length === 32 && (b[type >> 3] & (1 << (type & 7))) !== 0;
}

const argv = process.argv.slice(2);
let opArg = null, cosignerArg = null;
for (let i = 0; i < argv.length; i += 1) {
  if (argv[i] === '--op' && argv[i + 1]) opArg = normalizeTronAddress(argv[(i += 1)]);
  else if (argv[i] === '--cosigner' && argv[i + 1]) cosignerArg = normalizeTronAddress(argv[(i += 1)]);
  else {
    console.error(argv[i] === '--execute' ? 'REFUSED: read-only; --execute is not supported' : 'REFUSED: unknown argument ' + argv[i]);
    process.exit(2);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function post(endpoint, body) {
  await sleep(300);
  const r = await fetch(`${NILE_HOST}/${endpoint}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw Error(`${endpoint} HTTP ${r.status}`);
  return r.json();
}
const strip0x = (h) => String(h ?? '').replace(/^0x/i, '').toLowerCase();
const hex41Of = (wallet) => '41' + strip0x(wallet.address);
const msgOf = (r) => {
  const m = r?.Error ?? r?.result?.message ?? r?.message ?? '';
  return /^[0-9a-f]+$/i.test(m) && m.length % 2 === 0 ? Buffer.from(m, 'hex').toString('utf8') : String(m);
};

const checks = [];
function check(name, pass, detail = null) {
  checks.push({ name, pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
  if (!pass) throw Error('Check failed: ' + name + (detail ? ` (${detail})` : ''));
}

async function main() {
  console.log('READ-ONLY B1 check on Nile — no real keys, nothing broadcast.');
  const cfg = JSON.parse(fs.readFileSync(path.join(root, 'nile-proxy-config.local.json'), 'utf8'));
  const rehearsal = JSON.parse(fs.readFileSync(path.join(root, 'docs', 'evidence', 'nile-sync-rehearsal-2026-11-02.json'), 'utf8'));
  const V = normalizeTronAddress(rehearsal.V);
  const proxy = normalizeTronAddress(cfg.proxyAddress);
  const token = normalizeTronAddress(cfg.token);

  const g = await post('walletsolidity/getblockbynum', { num: 0 });
  check('solid genesis is the pinned Nile genesis', strip0x(g?.blockID) === NILE_GENESIS_BLOCK_ID);

  const params = Object.fromEntries(((await post('wallet/getchainparameters', {})).chainParameter ?? []).map((p) => [p.key, p.value ?? 0]));
  check('multi-sign enabled (getAllowMultiSign == 1)', params.getAllowMultiSign === 1);
  const fees = {
    updateAccountPermissionFeeSun: params.getUpdateAccountPermissionFee,
    multiSignFeeSun: params.getMultiSignFee,
    energyFeeSun: params.getEnergyFee,
  };
  console.log('note  fees ' + JSON.stringify(fees));

  // 1. V's current permission structure (solidified)
  const acct = await post('walletsolidity/getaccount', { address: V.base58, visible: true });
  const owner = acct?.owner_permission;
  const actives = acct?.active_permission ?? [];
  check('V has an owner permission', !!owner && Array.isArray(owner.keys), JSON.stringify(owner?.keys));
  const ownerIsSelfOnly = owner.threshold === 1 && owner.keys.length === 1 && owner.keys[0].address === V.base58;
  console.log(`note  V owner permission: threshold ${owner.threshold}, keys ${owner.keys.map((k) => `${k.address}:${k.weight}`).join(', ')}`);
  for (const a of actives) {
    console.log(`note  V active id ${a.id} "${a.permission_name}": threshold ${a.threshold}, keys ${a.keys.map((k) => `${k.address}:${k.weight}`).join(', ')}, TriggerSmartContract ${operationsAllow(a.operations, TRIGGER_SMART_CONTRACT) ? 'allowed' : 'NOT allowed'}`);
  }
  const usedIds = new Set(actives.map((a) => a.id));
  const opPermissionId = [2, 3, 4, 5, 6, 7, 8, 9].find((id) => !usedIds.has(id));
  check('a free Active Permission id exists for the OP permission', Number.isInteger(opPermissionId), `next id ${opPermissionId}`);

  // 2. Proposal (simulation addresses unless --op / --cosigner)
  const simOp = ethers.Wallet.createRandom();
  const simCosigner = ethers.Wallet.createRandom();
  const op = opArg ?? normalizeTronAddress(hex41Of(simOp));
  const cosigner = cosignerArg ?? normalizeTronAddress(hex41Of(simCosigner));
  const simulationOnly = !opArg || !cosignerArg;
  const OPS_TRIGGER_ONLY = operationsFor([TRIGGER_SMART_CONTRACT]);
  check('Trigger-only operations bitmap has exactly bit 31', OPS_TRIGGER_ONLY === '0000008000000000000000000000000000000000000000000000000000000000' && operationsAllow(OPS_TRIGGER_ONLY, 31) && !operationsAllow(OPS_TRIGGER_ONLY, 1));

  const keepOwner = { type: 0, permission_name: owner.permission_name ?? 'owner', threshold: owner.threshold, keys: owner.keys };
  const keepActives = actives.map((a) => ({ type: 2, permission_name: a.permission_name, threshold: a.threshold, operations: a.operations, keys: a.keys }));
  const variants = {
    'B1a-op-alone': { type: 2, permission_name: 'sync-op', threshold: 1, operations: OPS_TRIGGER_ONLY, keys: [{ address: op.base58, weight: 1 }] },
    'B1b-op-plus-policy-cosigner': { type: 2, permission_name: 'sync-op-2of2', threshold: 2, operations: OPS_TRIGGER_ONLY, keys: [{ address: op.base58, weight: 1 }, { address: cosigner.base58, weight: 1 }] },
  };
  const built = {};
  for (const [name, perm] of Object.entries(variants)) {
    const r = await post('wallet/accountpermissionupdate', { owner_address: V.base58, owner: keepOwner, actives: [...keepActives, perm], visible: true });
    const c = r?.raw_data?.contract?.[0];
    const echoed = c?.parameter?.value?.actives?.find((a) => a.permission_name === perm.permission_name);
    check(
      `node builds+validates AccountPermissionUpdate (${name}) — unsigned, not broadcast`,
      /^[0-9a-f]{64}$/.test(strip0x(r?.txID)) && c?.type === 'AccountPermissionUpdateContract' && echoed?.threshold === perm.threshold && strip0x(echoed?.operations) === OPS_TRIGGER_ONLY,
      msgOf(r) || strip0x(r?.txID),
    );
    built[name] = { unsignedTxID: strip0x(r.txID), permissionName: perm.permission_name, threshold: perm.threshold, keys: perm.keys.length };
  }
  const bad = await post('wallet/accountpermissionupdate', {
    owner_address: V.base58,
    owner: keepOwner,
    actives: [...keepActives, { ...variants['B1a-op-alone'], threshold: 2 }],
    visible: true,
  });
  check('node REJECTS an unreachable threshold (proves the build step really validates)', !bad?.txID, msgOf(bad));

  // 3. Signing path: Permission_id must be set before the txID is computed
  const param = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'uint256'], ['0x' + token.hex41.slice(2), AMOUNT]).slice(2);
  const trig = await post('wallet/triggersmartcontract', {
    owner_address: V.hex41,
    contract_address: proxy.hex41,
    function_selector: 'sync(address,uint256)',
    parameter: param,
    fee_limit: 50_000_000,
    call_value: 0,
    Permission_id: opPermissionId,
    visible: false,
  });
  const tx = trig?.transaction;
  const tc = tx?.raw_data?.contract?.[0];
  check('Proxy.sync tx builds with owner_address = V and Permission_id = OP permission', trig?.result?.result === true && strip0x(tc?.parameter?.value?.owner_address) === V.hex41 && tc?.Permission_id === opPermissionId, `Permission_id ${tc?.Permission_id}`);
  check('calldata is sync(token, 1000000) to Proxy, call_value 0', strip0x(tc?.parameter?.value?.contract_address) === proxy.hex41 && strip0x(tc?.parameter?.value?.data) === 'ef4fcafa' + param && !tc?.parameter?.value?.call_value);
  const sim = await post('wallet/triggerconstantcontract', { owner_address: V.hex41, contract_address: proxy.hex41, function_selector: 'sync(address,uint256)', parameter: param, visible: false });
  console.log(`note  Proxy.sync(1 TEST) simulation as V: result ${sim?.result?.result} ${msgOf(sim)} energy ${sim?.energy_used ?? '-'} (allowance is 0 after the rehearsal, so a revert is expected)`);

  const sign = (wallet, t) => {
    const s = wallet.signingKey.sign('0x' + strip0x(t.txID));
    return strip0x(s.r) + strip0x(s.s) + (s.v - 27).toString(16).padStart(2, '0');
  };
  const weightFor = async (permissionId, wallet) => {
    const t = permissionId === opPermissionId ? tx : (await post('wallet/triggersmartcontract', {
      owner_address: V.hex41, contract_address: proxy.hex41, function_selector: 'sync(address,uint256)', parameter: param,
      fee_limit: 50_000_000, call_value: 0, Permission_id: permissionId, visible: false,
    })).transaction;
    return post('wallet/getsignweight', { ...t, signature: [sign(wallet, t)] });
  };
  const wNew = await weightFor(opPermissionId, simOp);
  check(`today an OP signature on Permission_id ${opPermissionId} is rejected (permission does not exist yet)`, wNew?.result?.code !== 'ENOUGH_PERMISSION', `${wNew?.result?.code}: ${msgOf(wNew)}`);
  const wActive = await weightFor(2, simOp);
  check("today an OP signature on V's default active (id 2) is rejected (key not in permission)", wActive?.result?.code !== 'ENOUGH_PERMISSION', `${wActive?.result?.code}: ${msgOf(wActive)}`);

  const evidence = {
    package: 'sync-node-proxy',
    kind: 'nile-b1-active-permission-readonly',
    readOnly: true,
    broadcast: false,
    keysRead: false,
    simulationOnlyAddresses: simulationOnly,
    V: V.base58,
    proxy: proxy.base58,
    token: token.base58,
    fees,
    currentPermissions: { owner, actives, ownerIsSelfOnly },
    proposal: { opPermissionId, operationsTriggerOnly: OPS_TRIGGER_ONLY, op: op.base58, cosigner: cosigner.base58, built },
    signingPath: {
      unsignedSyncTxID: strip0x(tx.txID),
      permissionIdInRawData: tc.Permission_id,
      todayGetSignWeight: { [opPermissionId]: { code: wNew?.result?.code, message: msgOf(wNew) }, 2: { code: wActive?.result?.code, message: msgOf(wActive) } },
    },
    checks,
    writtenAt: new Date().toISOString(),
  };
  const out = path.join(root, 'cache', 'nile-op-permission-readonly.local.json');
  fs.writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n');
  console.log(`\nRead-only B1 check complete. Evidence: ${path.relative(root, out)}`);
  if (simulationOnly) console.log('note  OP / cosigner addresses above are SIMULATION-ONLY and must never be used in a real permission update.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error('\nSTOPPED: ' + (e?.message ?? String(e)));
    process.exitCode = 1;
  });
}
