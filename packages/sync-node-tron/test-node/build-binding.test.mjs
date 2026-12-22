import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  BUILD_DIR,
  LEGACY_BUILD_ID,
  PINNED_BUILDS,
  buildDir,
  buildIdOf,
  buildIdOfDir,
  canonicalJson,
  currentBuildId,
  deploymentBuildId,
  inputHashOf,
  loadArtifacts,
  root,
} from '../scripts/chain.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');
const { predictSpenderAddress } = require('../scripts/tron-address.cjs');

const frozenDir = (id) => path.join(root, 'build-tvm-frozen', PINNED_BUILDS[id].dir);
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

test('canonicalJson sorts keys at every level, so the input hash ignores key order and whitespace', () => {
  const a = { settings: { optimizer: { runs: 200, enabled: true }, evmVersion: 'cancun' }, sources: { 'b.sol': { content: 'x' }, 'a.sol': { content: 'y' } } };
  const b = JSON.parse(JSON.stringify({ sources: { 'a.sol': { content: 'y' }, 'b.sol': { content: 'x' } }, settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 } } }, null, 2));
  assert.equal(canonicalJson(a), canonicalJson(b));
  assert.equal(inputHashOf(a), inputHashOf(b));
  assert.notEqual(inputHashOf(a), inputHashOf({ ...a, sources: { ...a.sources, 'a.sol': { content: 'y ' } } }), 'one source byte changes the hash');
  assert.notEqual(inputHashOf(a), inputHashOf({ ...a, settings: { ...a.settings, evmVersion: 'paris' } }), 'settings change the hash');
  assert.throws(() => canonicalJson({ x: undefined }), /undefined/);
});

test('build ids are content addressed; a pinned id needs both its settings and its exact input hash', () => {
  const compiler = { version: '0.8.26+commit.8a97fa7a', evmVersion: 'cancun', viaIR: true };
  const pinnedHash = PINNED_BUILDS['0.8.26-cancun-ir'].inputHash;
  assert.equal(buildIdOf(compiler, pinnedHash), '0.8.26-cancun-ir');
  const other = '0x' + 'ab'.repeat(32);
  assert.equal(buildIdOf(compiler, other), '0.8.26-cancun-ir-' + 'ab'.repeat(6));
  assert.equal(buildIdOf({ ...compiler, viaIR: false }, pinnedHash), '0.8.26-cancun-' + pinnedHash.slice(2, 14));
  assert.throws(() => buildIdOf(compiler, 'nope'), /inputHash/);
  assert.throws(() => buildIdOf({ version: 'x' }, other), /compiler\.json/);
});

test('every pinned id resolves only to its own snapshot, never to build-tvm', (t) => {
  for (const id of Object.keys(PINNED_BUILDS)) {
    if (!fs.existsSync(path.join(frozenDir(id), 'SHA256SUMS.json'))) return t.skip(`snapshot of ${id} missing`);
    assert.equal(buildDir(id), frozenDir(id), id);
    assert.notEqual(buildDir(id), BUILD_DIR, id);
    assert.equal(buildIdOfDir(frozenDir(id)), id, `${id} snapshot recomputes to its own id`);
    const sums = readJson(path.join(frozenDir(id), 'SHA256SUMS.json'));
    for (const [file, sum] of Object.entries(sums)) {
      assert.equal(ethers.sha256(fs.readFileSync(path.join(frozenDir(id), file))).slice(2), sum, `${id}/${file}`);
    }
  }
  const artifacts = loadArtifacts(LEGACY_BUILD_ID);
  assert.equal(artifacts.buildId, LEGACY_BUILD_ID);
  assert.ok(artifacts.TRC1967Proxy.bytecode.length > 0);
  assert.throws(() => loadArtifacts('9.9.9-missing'), /neither build-tvm nor a snapshot/);
});

test('the current build-tvm gets its own content-addressed id and resolves to build-tvm', (t) => {
  if (!fs.existsSync(path.join(BUILD_DIR, 'standard-input.json'))) return t.skip('run compile:tvm first');
  const id = currentBuildId();
  const input = readJson(path.join(BUILD_DIR, 'standard-input.json'));
  assert.equal(id, buildIdOf(readJson(path.join(BUILD_DIR, 'compiler.json')), inputHashOf(input)));
  assert.equal(buildDir(id), BUILD_DIR);
  if (!PINNED_BUILDS[id]) assert.match(id, /^\d+\.\d+\.\d+-\w+(-ir)?-[0-9a-f]{12}$/);
  for (const source of Object.values(input.sources)) assert.equal(typeof source.content, 'string', 'every source is inline');
});

test('manifests without buildId bind to the frozen paris build; CREATE2 differs across builds', (t) => {
  if (!fs.existsSync(path.join(BUILD_DIR, 'TRC1967Proxy.json'))) return t.skip('run compile:tvm first');
  if (!fs.existsSync(path.join(frozenDir(LEGACY_BUILD_ID), 'TRC1967Proxy.json'))) return t.skip('frozen snapshot missing');
  const tmp = path.join(root, 'cache', 'build-binding-test-manifest.json');
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ chainId: 3448148188 }) + '\n');
  try {
    assert.equal(deploymentBuildId({ manifestFile: tmp }), LEGACY_BUILD_ID);
    assert.equal(deploymentBuildId({}), currentBuildId());
  } finally {
    fs.unlinkSync(tmp);
  }
  const factory = 'TCRMqc6jWtmWisRE2yN42kFaH3FbZLu76E';
  const owner = 'TKvQtJNpvf7KbwH6nBqEbQ3i5foXvpKyLD';
  const implementation = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
  const args = { factory, implementation, owner, nonce: 1 };
  const legacy = predictSpenderAddress({ ...args, proxyBytecode: '0x' + loadArtifacts(LEGACY_BUILD_ID).TRC1967Proxy.bytecode });
  const current = predictSpenderAddress({ ...args, proxyBytecode: '0x' + loadArtifacts().TRC1967Proxy.bytecode });
  assert.notEqual(legacy.evm, current.evm);
});
