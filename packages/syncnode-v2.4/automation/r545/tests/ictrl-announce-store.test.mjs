import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  announceIctrlHosts,
  isAllowedIctrlHostIp,
  listIctrlAnnouncements,
  normalizeAnnounceHost,
} from '../ictrl-announce-store.mjs';

test('should accept LAN and Tailscale IPs only for announce', () => {
  assert.equal(isAllowedIctrlHostIp('192.168.8.20'), true);
  assert.equal(isAllowedIctrlHostIp('100.83.198.20'), true);
  assert.equal(isAllowedIctrlHostIp('10.0.0.5'), true);
  assert.equal(isAllowedIctrlHostIp('8.8.8.8'), false);
  assert.equal(isAllowedIctrlHostIp('127.0.0.1'), false);
  assert.equal(normalizeAnnounceHost('192.168.8.20'), '192.168.8.20:8200');
  assert.equal(normalizeAnnounceHost('192.168.8.20:8200'), '192.168.8.20:8200');
  assert.equal(normalizeAnnounceHost('192.168.8.20:8201'), null);
  assert.equal(normalizeAnnounceHost('8.8.8.8:8200'), null);
});

test('should persist announce and expose latest for Windows watch', () => {
  const storePath = path.join(os.tmpdir(), `ictrl-announce-${Date.now()}.json`);
  try {
    const out = announceIctrlHosts({
      hosts: ['192.168.8.44:8200', '100.64.1.2:8200', '8.8.8.8:8200'],
      source: 'test',
    }, { storePath, now: Date.now() });
    assert.equal(out.ok, true);
    assert.deepEqual(out.accepted.sort(), ['100.64.1.2:8200', '192.168.8.44:8200']);
    const listed = listIctrlAnnouncements({ storePath });
    assert.equal(listed.ok, true);
    assert.equal(listed.announcements.length, 2);
    assert.ok(listed.latest.host);
  } finally {
    fs.rmSync(storePath, { force: true });
  }
});

test('should reject empty announce payload', () => {
  const storePath = path.join(os.tmpdir(), `ictrl-announce-empty-${Date.now()}.json`);
  assert.throws(
    () => announceIctrlHosts({ hosts: ['1.1.1.1:8200'] }, { storePath }),
    (e) => e.code === 'ICTRL_ANNOUNCE_EMPTY',
  );
});
