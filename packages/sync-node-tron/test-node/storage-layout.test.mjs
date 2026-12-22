import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { check, erc7201, EXPECTED } = require('../scripts/check-storage-layout.cjs');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('erc7201 reproduces the OpenZeppelin Initializable namespace slot', () => {
  assert.equal(erc7201('openzeppelin.storage.Initializable'), '0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00');
});

test('TVM build keeps ops/maxBatchSize/factory/__gap[46] for every node implementation', (t) => {
  if (!fs.existsSync(path.join(root, 'build-tvm/SyncEngineV3.json'))) return t.skip('run compile:tvm first');
  const result = check();
  assert.deepEqual(result.failures, []);
  for (const layout of Object.values(result.results)) assert.deepEqual(layout, EXPECTED);
});
