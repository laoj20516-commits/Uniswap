import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { immutableValues, maskImmutables } from '../scripts/chain.mjs';
import { flatten, maskAllMetadata, stripMetadata } from '../scripts/tronscan-bundle.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifact = (name) => JSON.parse(fs.readFileSync(path.join(root, 'build-tvm', name + '.json'), 'utf8')).evm;
const word = (hex20) => '0x' + '0'.repeat(24) + hex20;

test('should mask immutables so only the immutable values may differ, and read each value back', () => {
  const { object, immutableReferences: refs } = artifact('SyncAccountFactory').deployedBytecode;
  const [ranges] = Object.values(refs);
  const impl = 'ab'.repeat(20);
  const deployed = ranges.reduce((hex, { start, length }) => hex.slice(0, start * 2) + word(impl).slice(2) + hex.slice((start + length) * 2), object.toLowerCase());
  assert.notEqual(deployed, object.toLowerCase());
  assert.equal(maskImmutables(deployed, refs), maskImmutables(object, refs));
  assert.deepEqual(Object.values(immutableValues(deployed, refs)), [[word(impl)]]);
  const tampered = deployed.slice(0, 10) + (deployed[10] === '0' ? '1' : '0') + deployed.slice(11);
  assert.notEqual(maskImmutables(tampered, refs), maskImmutables(object, refs));
  assert.throws(() => maskImmutables(object.slice(0, 100), refs), /outside the runtime/);
});

test('should strip trailing tron-solc metadata and mask embedded metadata blobs', () => {
  const factory = artifact('SyncAccountFactory').deployedBytecode.object.toLowerCase();
  const proxyInit = artifact('TRC1967Proxy').bytecode.object.toLowerCase();
  const { code, metadata } = stripMetadata(factory);
  assert.equal(code.slice(2) + metadata.slice(2), factory);
  assert.match(metadata, /^0xa36474726f6e5822/);
  assert.ok(factory.includes(proxyInit), 'factory runtime embeds the proxy creation code');
  const masked = maskAllMetadata(factory);
  assert.equal(masked.split('<metadata>').length - 1, 2, 'own metadata + embedded proxy metadata');
  const otherHash = factory.replace(/(a36474726f6e58221220)[0-9a-f]{64}/g, (m, p) => p + 'cd'.repeat(32));
  assert.notEqual(otherHash, factory);
  assert.equal(maskAllMetadata(otherHash), masked);
  assert.throws(() => stripMetadata('0x00ffff'), /no CBOR metadata/);
});

test('should flatten dependency-first, drop imports and extra SPDX lines, and refuse aliased imports', () => {
  const sources = {
    'contracts/A.sol': { content: '// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\nimport {B} from "./lib/B.sol";\nimport "@oz/C.sol";\ncontract A is B {}\n' },
    'contracts/lib/B.sol': { content: '// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\nimport {C} from "@oz/C.sol";\ncontract B is C {}\n' },
    '@oz/C.sol': { content: '// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract C {}\n' },
  };
  const { files, source } = flatten(sources, 'contracts/A.sol');
  assert.deepEqual(files, ['@oz/C.sol', 'contracts/lib/B.sol', 'contracts/A.sol']);
  assert.equal(source.match(/SPDX-License-Identifier/g).length, 1);
  assert.doesNotMatch(source, /^\s*import\b/m);
  assert.ok(source.indexOf('contract C') < source.indexOf('contract B') && source.indexOf('contract B') < source.indexOf('contract A'));
  assert.throws(() => flatten({ ...sources, 'contracts/A.sol': { content: 'import {B as X} from "./lib/B.sol";' } }, 'contracts/A.sol'), /aliased/);
  assert.throws(() => flatten(sources, 'contracts/Missing.sol'), /missing/);
});
