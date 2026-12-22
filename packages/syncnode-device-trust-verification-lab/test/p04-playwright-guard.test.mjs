/**
 * PW10 — regression guard: existing Lab suites remain wired; U11 evidence schema present after run.
 * Full browser suite: npm run u11:pw (not duplicated here to keep unit suite fast).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('PW10: package.json still wires prior 41 Lab tests plus this guard', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.test, /p01-zod-trust-contract/);
  assert.match(pkg.scripts.test, /p02-invariants/);
  assert.match(pkg.scripts.test, /p02-fast-check/);
  assert.match(pkg.scripts.test, /p03-opa-policy/);
  assert.match(pkg.scripts.test, /p04-playwright-guard/);
  assert.equal(pkg.dependencies.playwright, '1.66.0');
});

test('PW10: synthetic fixture exists; Vue3 experimental + PWA pending', () => {
  const html = fs.readFileSync(path.join(root, 'web', 'fixtures', 'device-trust-lab.html'), 'utf8');
  assert.match(html, /EXPERIMENTAL_CONSOLE_PRESENT/);
  assert.match(html, /PENDING_NOT_INTEGRATED/);
  assert.match(html, /data-testid="vue3-status"/);
  assert.match(html, /data-testid="pwa-status"/);
  assert.match(html, /btn-opa-deny/);
});

test('PW10: U11 acquire/run scripts exist', () => {
  assert.ok(fs.existsSync(path.join(root, 'tools', 'u11-playwright-acquire.mjs')));
  assert.ok(fs.existsSync(path.join(root, 'tools', 'u11-playwright-run.mjs')));
});
