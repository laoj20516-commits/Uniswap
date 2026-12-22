import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('IR14: Vue3 experimental console files exist; PWA/WebKit still pending in STATUS', () => {
  assert.ok(fs.existsSync(path.join(root, 'web', 'console', 'index.html')));
  assert.ok(fs.existsSync(path.join(root, 'web', 'console', 'app.mjs')));
  const status = JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8'));
  assert.equal(status.VUE3_INTEGRATED, false);
  assert.equal(status.PWA_INTEGRATED, false);
  assert.equal(status.WEBKIT_VERIFIED, false);
  assert.equal(status.DEVICE_TRUST_VERIFIED, false);
  assert.equal(status.FINAL_RELEASE, 'BLOCKED');
});

test('IR14: console refuses to be treated as formal PASS artifact', () => {
  const app = fs.readFileSync(path.join(root, 'web', 'console', 'app.mjs'), 'utf8');
  assert.match(app, /DEVICE_TRUST_VERIFIED = false/);
  assert.match(app, /does NOT flip DEVICE_TRUST_VERIFIED/);
});

test('IR14/L08: Vue console exposes crypto evidence panel without formal writeback', () => {
  assert.ok(fs.existsSync(path.join(root, 'web', 'console', 'l08-evidence.mjs')));
  const app = fs.readFileSync(path.join(root, 'web', 'console', 'app.mjs'), 'utf8');
  assert.match(app, /l08-panel/);
  assert.match(app, /authorizationGranted stays false/);
  assert.match(app, /NOT_GRANTED/);
});

test('IR14/PWA: experimental SW + manifest exist; PWA_INTEGRATED stays false in STATUS', () => {
  assert.ok(fs.existsSync(path.join(root, 'web', 'console', 'sw.js')));
  assert.ok(fs.existsSync(path.join(root, 'web', 'console', 'manifest.webmanifest')));
  const sw = fs.readFileSync(path.join(root, 'web', 'console', 'sw.js'), 'utf8');
  assert.match(sw, /dt-lab-l08-v1/);
  assert.match(sw, /PWA_INTEGRATED: false/);
  const status = JSON.parse(fs.readFileSync(path.join(root, 'STATUS.json'), 'utf8'));
  assert.equal(status.PWA_INTEGRATED, false);
});
