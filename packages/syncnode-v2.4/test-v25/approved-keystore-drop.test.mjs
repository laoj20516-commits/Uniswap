import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {persistApprovedKeystore} from '../../sync-node-tron/scripts/unified-workflow/approved-keystore-drop.mjs';
import {fakeAcl} from '../../sync-node-tron/test-node/helpers/fake-acl.mjs';

const keystore = JSON.stringify({
  version: 3,
  crypto: {
    cipher: 'aes-128-ctr',
    ciphertext: 'ab'.repeat(32),
    cipherparams: {iv: 'cd'.repeat(16)},
    kdf: 'pbkdf2',
    kdfparams: {dklen: 32, salt: 'ef'.repeat(16), c: 1000, prf: 'hmac-sha256'},
    mac: '12'.repeat(32),
  },
});

test('approved migration persists only the encrypted V3 keystore', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'approved-keystore-drop-'));
  const backupHash = createHash('sha256').update(keystore).digest('hex');
  const written = persistApprovedKeystore({dir, keystore, backupHash, acl: fakeAcl(), repoRoot: null});
  assert.equal(fs.readFileSync(written.file, 'utf8'), keystore);
  assert.equal(path.basename(written.file), backupHash + '.json');
  assert.equal(persistApprovedKeystore({dir, keystore, backupHash, acl: fakeAcl(), repoRoot: null}).existed, true);
  assert.throws(() => persistApprovedKeystore({dir, keystore: keystore + ' ', backupHash, acl: fakeAcl(), repoRoot: null}), /backup hash/);
  fs.rmSync(dir, {recursive: true, force: true});
});
