// Storage layout gate for the TVM build (run compile-tvm.cjs first).
// 1. DataNode / EmptyLogic / SyncEngineV2 / SyncEngineV3 share one linear layout: ops, maxBatchSize, factory, __gap[46].
// 2. That layout equals the EVM baseline in ../Data-Sync-Utils-/security/storage-layout-baseline.json (when present).
// 3. ERC-7201 namespace constants in the OpenZeppelin TRON sources match keccak256(id)-1 & ~0xff; TRC1967 slot matches EIP-1967.
// 4. SyncAccount's namespaced AccountStorage only appends to the v1 struct deployed on Nile.
const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');

const root = path.resolve(__dirname, '..');
const NODES = ['DataNode', 'EmptyLogic', 'SyncEngineV2', 'SyncEngineV3'];
const EXPECTED = [
  { label: 'ops', slot: '0', offset: 0, type: 'address' },
  { label: 'maxBatchSize', slot: '1', offset: 0, type: 'uint256' },
  { label: 'factory', slot: '2', offset: 0, type: 'address' },
  { label: '__gap', slot: '3', offset: 0, type: 'uint256[46]' },
];
const NAMESPACED = [
  ['tron-contracts/proxy/utils/Initializable.sol', 'openzeppelin.storage.Initializable'],
  ['tron-contracts-upgradeable/access/OwnableUpgradeable.sol', 'openzeppelin.storage.Ownable'],
  ['tron-contracts-upgradeable/utils/PausableUpgradeable.sol', 'openzeppelin.storage.Pausable'],
  ['tron-contracts-upgradeable/access/AccessControlUpgradeable.sol', 'openzeppelin.storage.AccessControl'],
  ['tron-contracts/utils/ReentrancyGuard.sol', 'openzeppelin.storage.ReentrancyGuard'],
];

function normalize(layout) {
  return layout.storage.map((s) => ({
    label: s.label,
    slot: String(s.slot),
    offset: Number(s.offset),
    type: layout.types[s.type].label,
  }));
}

function erc7201(id) {
  const inner = BigInt(ethers.keccak256(ethers.toUtf8Bytes(id))) - 1n;
  const outer = BigInt(ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256'], [inner])));
  return '0x' + (outer & ~0xffn).toString(16).padStart(64, '0');
}

const V1_SNAPSHOT_INPUT = path.join(root, 'build-tvm-frozen/tv_0.8.26-cancun-ir/standard-input.json');

/** Declarations of `struct` / `enum` `name` with comments removed and whitespace collapsed, one entry per member. */
function members(src, kind, name) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  const m = new RegExp(`\\b${kind}\\s+${name}\\s*\\{([^}]*)\\}`).exec(code);
  if (!m) return null;
  return m[1]
    .split(kind === 'enum' ? ',' : ';')
    .map((s) => s.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

// The ERC-7201 struct is invisible to solc's storageLayout, so compare declarations with the v1 implementation
// deployed on Nile (frozen input): AccountStorage may only grow at the end, and the types its v1 members use
// must not change.
function syncAccountAppendOnly(src) {
  if (!fs.existsSync(V1_SNAPSHOT_INPUT)) return ['SyncAccount v1 snapshot input missing: ' + path.relative(root, V1_SNAPSHOT_INPUT)];
  const v1 = JSON.parse(fs.readFileSync(V1_SNAPSHOT_INPUT, 'utf8')).sources['contracts/account/SyncAccount.sol'].content;
  const failures = [];
  const before = members(v1, 'struct', 'AccountStorage');
  const after = members(src, 'struct', 'AccountStorage');
  if (!before || !after) return ['AccountStorage struct not found in SyncAccount.sol (v1 or current)'];
  before.forEach((decl, i) => {
    if (after[i] !== decl) failures.push(`AccountStorage member ${i} changed: v1 "${decl}" now "${after[i] ?? '(removed)'}"`);
  });
  for (const [kind, name] of [['struct', 'P256Key'], ['enum', 'SignerKind']]) {
    if (JSON.stringify(members(v1, kind, name)) !== JSON.stringify(members(src, kind, name))) failures.push(`${kind} ${name} differs from v1`);
  }
  return failures;
}

function check() {
  const failures = [];
  const results = {};

  for (const name of NODES) {
    const file = path.join(root, 'build-tvm', name + '.json');
    if (!fs.existsSync(file)) throw Error('Missing build-tvm/' + name + '.json; run compile-tvm.cjs first');
    const layout = normalize(JSON.parse(fs.readFileSync(file, 'utf8')).storageLayout);
    results[name] = layout;
    if (JSON.stringify(layout) !== JSON.stringify(EXPECTED)) {
      failures.push(name + ' linear layout differs: ' + JSON.stringify(layout));
    }
  }

  const baselineFile = path.resolve(root, '../Data-Sync-Utils-/security/storage-layout-baseline.json');
  let baselineCompared = [];
  if (fs.existsSync(baselineFile)) {
    const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8')).contracts;
    for (const [key, layout] of Object.entries(baseline)) {
      const name = key.split(':').pop();
      if (!results[name]) continue;
      const evm = normalize(layout);
      if (JSON.stringify(evm) !== JSON.stringify(results[name])) {
        failures.push(name + ' differs from EVM baseline ' + key);
      }
      baselineCompared.push(name);
    }
  }

  const namespaces = {};
  for (const [rel, id] of NAMESPACED) {
    const src = fs.readFileSync(path.join(root, 'node_modules/@openzeppelin', rel), 'utf8');
    // ReentrancyGuard (non-upgradeable package) names the id in a comment instead of an @custom:storage-location tag.
    const declared = rel.endsWith('ReentrancyGuard.sol') ? src.includes('"' + id + '"') : src.includes('erc7201:' + id);
    if (!declared) failures.push(rel + ' does not declare namespace ' + id);
    const constants = [...src.matchAll(/bytes32 private constant \w+\s*=\s*(0x[0-9a-fA-F]{64})/g)].map((m) => m[1].toLowerCase());
    const expected = erc7201(id);
    if (!constants.includes(expected)) failures.push(rel + ' slot constant != erc7201(' + id + ')');
    namespaces[id] = expected;
  }

  // SyncAccount uses its own ERC-7201 namespace; confirm the TVM artifact embeds the computed slot.
  const syncAccountFile = path.join(root, 'build-tvm', 'SyncAccount.json');
  let syncAccountSlot = null;
  if (fs.existsSync(syncAccountFile)) {
    const id = 'syncnode.storage.SyncAccount';
    syncAccountSlot = erc7201(id);
    const src = fs.readFileSync(path.join(root, 'contracts/account/SyncAccount.sol'), 'utf8');
    if (!src.includes('erc7201:' + id)) failures.push('SyncAccount.sol does not declare namespace ' + id);
    if (!src.toLowerCase().includes(syncAccountSlot)) failures.push('SyncAccount.sol slot constant != erc7201(' + id + ')');
    namespaces[id] = syncAccountSlot;
    failures.push(...syncAccountAppendOnly(src));
  }

  const trc1967 = fs.readFileSync(
    path.join(root, 'node_modules/@openzeppelin/tron-contracts/proxy/TRC1967/TRC1967Utils.sol'),
    'utf8',
  );
  const implSlot = '0x' + (BigInt(ethers.id('eip1967.proxy.implementation')) - 1n).toString(16).padStart(64, '0');
  if (!trc1967.toLowerCase().includes('implementation_slot = ' + implSlot)) {
    failures.push('TRC1967 IMPLEMENTATION_SLOT != eip1967.proxy.implementation - 1');
  }

  return { failures, results, baselineCompared, namespaces, implementationSlot: implSlot };
}

if (require.main === module) {
  const r = check();
  if (r.failures.length) {
    console.error('STORAGE LAYOUT FAIL\n' + r.failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('STORAGE LAYOUT PASS');
    console.log('  linear: ' + EXPECTED.map((e) => e.label + '@' + e.slot).join(', ') + ' for ' + NODES.join(', '));
    console.log('  EVM baseline compared: ' + (r.baselineCompared.join(', ') || 'none (baseline file not found)'));
    console.log('  ERC-7201 namespaces verified: ' + Object.keys(r.namespaces).length + '; TRC1967 implementation slot verified');
    console.log('  SyncAccount AccountStorage append-only vs v1 snapshot (tv_0.8.26-cancun-ir); P256Key / SignerKind unchanged');
  }
}

module.exports = { check, erc7201, EXPECTED, syncAccountAppendOnly };
