import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('U12: vitest dependency and scripts are wired; node:test suite still present', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkg.devDependencies?.vitest || pkg.dependencies?.vitest, '3.2.7');
  assert.match(pkg.scripts['test:vitest'] || pkg.scripts['u12:vitest'] || '', /vitest|u12/);
  assert.match(pkg.scripts.test, /p06-sqlite/);
  assert.match(pkg.scripts.test, /p07-vitest-guard/);
});

test('U12: vitest config and unified suite exist', () => {
  assert.ok(fs.existsSync(path.join(root, 'vitest.config.mjs')));
  assert.ok(fs.existsSync(path.join(root, 'vitest', 'u12-unified.test.mjs')));
});
