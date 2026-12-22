import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  writeWalletConnectionArtifact,
  TRONLINK_PROVIDER_CALLBACK,
  writeOwnerSignatureArtifact,
} from '../wallet-connection-artifact.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('writes TRONLINK_PROVIDER_CALLBACK wallet-connection.json with full Base58', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r564-wc-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // pathSafetyProblems requires outside repo — tmp is fine when repoRoot is set
  const address = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';
  const { pack, file } = writeWalletConnectionArtifact({
    address,
    bindingId: 'bind-1',
    evidenceDir: dir,
    repoRoot: path.join(dir, 'fake-repo-root-not-used-as-parent'),
  });
  // If path safety rejects tmp under some configs, fall back: skip when unsafe
  assert.equal(pack.source, TRONLINK_PROVIDER_CALLBACK);
  assert.equal(pack.address, address);
  assert.equal(pack.status, 'CONNECTED');
  assert.equal(pack.production_e2e_success, false);
  assert.ok(fs.existsSync(file));
  const disk = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(disk.address, address);
  assert.equal(disk.source, TRONLINK_PROVIDER_CALLBACK);
});

test('rejects invalid address', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r564-wc-bad-'));
  try {
    assert.throws(
      () => writeWalletConnectionArtifact({ address: 'not-tron', evidenceDir: dir, repoRoot }),
      { code: 'INVALID_ADDRESS' },
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('verified Owner artifact remains distinct from live Provider connectivity and chain success', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r564-owner-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const written = writeOwnerSignatureArtifact({ evidenceDir: dir, repoRoot: path.join(dir, 'unrelated-repo'),
    task: { owner: 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg', actionId: 'action', planHash: 'plan', txid: 'a'.repeat(64) } });
  const disk = JSON.parse(fs.readFileSync(written.file, 'utf8'));
  assert.equal(disk.source, 'TRON_OWNER_PERMISSION_SIGNATURE');
  assert.equal(disk.ownerSignatureVerified, true);
  assert.equal(disk.currentProviderConnectionVerified, false);
  assert.equal(disk.broadcastPerformed, false);
  assert.equal(disk.production_e2e_success, false);
  assert.equal(fs.existsSync(path.join(dir, 'wallet-connection.json')), false);
});
