// Contract guard for the ONE non-public dependency of network evidence: the pinned
// WalletConnect adapter keeps the approved session on private fields. network-evidence.mjs reads
// `_wallet._session` / `_wallet.provider.session` read-only. These tests do not make that a stable
// interface — they make a change to it LOUD: rebuilding the bundle or bumping a pin fails here,
// and the reader then has to be re-verified instead of silently degrading to UNKNOWN in the field.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = new URL('..', import.meta.url);
const read = relative => readFileSync(fileURLToPath(new URL(relative, root)), 'utf8');

const PINNED = Object.freeze({
  '@tronweb3/tronwallet-adapter-walletconnect': '3.1.0',
  '@walletconnect/sign-client': '2.23.9',
});

test('should keep the WalletConnect packages whose private session layout was reviewed on the same pins', () => {
  const pkg = JSON.parse(read('package.json'));
  const declared = {...pkg.dependencies, ...pkg.devDependencies};
  for (const [name, version] of Object.entries(PINNED)) {
    assert.equal(declared[name], version, name + ' changed: re-verify readWalletConnectSessionEvidence before accepting');
  }
});

test('should still contain the private session fields the evidence reader depends on in the vendored bundle', () => {
  const bundle = read('web/v25/vendor/walletconnect-adapter.bundle.js');
  assert.ok(bundle.includes('this._wallet='), 'adapter no longer assigns _wallet');
  assert.ok(bundle.includes('this._session='), 'wallet no longer assigns _session');
  assert.ok(bundle.includes('this.provider='), 'wallet no longer assigns provider');
  // Approved namespaces are what the reader consumes.
  assert.ok(bundle.includes('this._session.topic') || bundle.includes('_session?.topic'), 'session topic access changed');
});

test('should not read session internals anywhere except the single reader module', () => {
  for (const file of ['web/v25/tron-wallet.mjs', 'web/v25/network-identity.mjs', 'web/v25/walletconnect-diagnostics.mjs']) {
    assert.ok(!/\._wallet\b|\._session\b/.test(read(file)), file + ' must go through network-evidence.mjs');
  }
  assert.ok(/_wallet/.test(read('web/v25/network-evidence.mjs')));
});
