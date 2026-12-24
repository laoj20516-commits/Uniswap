import test from 'node:test';
import assert from 'node:assert/strict';
import { openV25OwnerSession, probeDeviceApprovalHandoff } from '../../../web/pwa/v25-owner-session.js';
import { createR548Service } from '../service.mjs';
import { hexAddress } from '../../../../sync-node-tron/scripts/unified-workflow/policy.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const OWNER = 'TURkt1DrJpL97drta3wPYdRLUjkHXXmUtg';
const SIGNER = 'TR1AvmM1APDtN5TA4FegpbUp657QUVWVwi';
const TOKEN = 'c'.repeat(43);

test('openV25OwnerSession rejects non-session challenge messages', async () => {
  await assert.rejects(
    openV25OwnerSession({
      owner: OWNER,
      signMessage: async () => 'sig',
      fetchApi: async () => ({ id: '1', message: 'not a session challenge' }),
    }),
    { code: 'OWNER_CHALLENGE_INVALID' },
  );
});

function pendingChallengeMissing() {
  return Object.assign(new Error('CHALLENGE_NOT_PENDING'), {
    status: 404,
    code: 'CHALLENGE_NOT_PENDING',
    body: { error: 'CHALLENGE_NOT_PENDING', code: 'CHALLENGE_NOT_PENDING' },
  });
}

test('openV25OwnerSession completes challenge → sign → session', async () => {
  const calls = [];
  const session = await openV25OwnerSession({
    owner: OWNER,
    signMessage: async (message) => {
      calls.push('sign');
      assert.match(message, /^SyncNode V2\.5 Wallet Session/);
      return 'sig-hex';
    },
    fetchApi: async (url, opts) => {
      calls.push(url);
      if (url === `/api/session/challenge?owner=${encodeURIComponent(OWNER)}`) {
        throw pendingChallengeMissing();
      }
      if (url === '/api/session/challenge') {
        assert.equal(JSON.parse(opts.body).owner, OWNER);
        return { id: 'chal', message: 'SyncNode V2.5 Wallet Session\nOwner: x', expiresAt: 1 };
      }
      if (url === '/api/session') {
        assert.deepEqual(JSON.parse(opts.body), { id: 'chal', signatures: ['sig-hex'] });
        return { token: TOKEN, expiresAt: 2, owner: OWNER };
      }
      throw new Error(url);
    },
  });
  assert.equal(session.token, TOKEN);
  assert.equal(session.ownershipVerified, true);
  assert.equal(session.PRODUCTION_E2E_SUCCESS, false);
  assert.deepEqual(calls, [
    `/api/session/challenge?owner=${encodeURIComponent(OWNER)}`,
    '/api/session/challenge',
    'sign',
    '/api/session',
  ]);
});

test('openV25OwnerSession reuses a pending challenge and does not create another', async () => {
  const calls = [];
  const pending = {
    id: 'chal-pending',
    message: 'SyncNode V2.5 Wallet Session\nOwner: pending',
    expiresAt: Date.now() + 60_000,
  };
  const session = await openV25OwnerSession({
    owner: OWNER,
    signMessage: async (message) => {
      calls.push('sign');
      assert.equal(message, pending.message);
      return 'sig-hex';
    },
    fetchApi: async (url, opts) => {
      calls.push(url);
      if (url === `/api/session/challenge?owner=${encodeURIComponent(OWNER)}`) {
        return pending;
      }
      if (url === '/api/session/challenge') {
        throw new Error('must not create a new challenge when one is pending');
      }
      if (url === '/api/session') {
        assert.deepEqual(JSON.parse(opts.body), { id: pending.id, signatures: ['sig-hex'] });
        return { token: TOKEN, expiresAt: 2, owner: OWNER };
      }
      throw new Error(url);
    },
  });
  assert.equal(session.token, TOKEN);
  assert.equal(session.challengeId, pending.id);
  assert.deepEqual(calls, [
    `/api/session/challenge?owner=${encodeURIComponent(OWNER)}`,
    'sign',
    '/api/session',
  ]);
});

test('probeDeviceApprovalHandoff does not claim E2E when R52 disabled', async () => {
  const out = await probeDeviceApprovalHandoff({
    token: TOKEN,
    fetchApi: async (url) => {
      if (url === '/api/r52/status') return { enabled: false };
      throw new Error(url);
    },
  });
  assert.equal(out.r52Enabled, false);
  assert.equal(out.readyForDeviceApproval, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('probeDeviceApprovalHandoff splits KeyVault init block from device-binding lane', async () => {
  const out = await probeDeviceApprovalHandoff({
    token: TOKEN,
    fetchApi: async (url) => {
      if (url === '/api/r52/status') return { enabled: true };
      if (url === '/api/owner-migration/handoff-status') {
        return {
          turn: 'ACCOUNT_KEYVAULT_REQUIRED',
          vaultScope: 'account',
          vaultConfigured: false,
          depositReady: false,
          boundDeviceCount: 2,
          DEVICE_TRUST_STATUS: 'TRUST_VERIFIED',
          DEVICE_TRUST_VERIFIED: false,
          suggestedDeviceId: 'ab'.repeat(32),
          unifiedUsesAccountVault: true,
        };
      }
      throw new Error(`must not issue migration without deposit: ${url}`);
    },
  });
  assert.equal(out.blockedReason, 'ACCOUNT_V3_DEPOSIT_REQUIRED');
  assert.equal(out.status, 'KEYVAULT_INIT_BLOCKED');
  assert.equal(out.blockedLane, 'KEYVAULT_INITIALIZE_ONLY');
  assert.equal(out.readyForDeviceApproval, false);
  assert.equal(out.lanes.deviceBindingReady, true);
  assert.equal(out.lanes.keyVaultInitializeReady, false);
  assert.equal(out.lanes.tradeAuthorizationReady, false);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('probeDeviceApprovalHandoff reports DEVICE_BINDING_REQUIRED instead of DONE when the Owner has no bound device', async () => {
  const calls = [];
  // Exact shape a pre-fix server returned on the phone: wallet A's vault is configured, this Owner has no device.
  const legacyHandoff = { turn: 'DONE', vaultConfigured: true, depositReady: false, suggestedDeviceId: null, boundDeviceCount: 0, deviceApprovalRequired: true };
  const out = await probeDeviceApprovalHandoff({
    token: TOKEN,
    deviceId: 'ab'.repeat(32),
    fetchApi: async (url) => {
      calls.push(url);
      if (url === '/api/r52/status') return { enabled: true };
      if (url === '/api/owner-migration/handoff-status') return legacyHandoff;
      throw new Error(`no DeviceApproval request may be issued without a bound device: ${url}`);
    },
  });
  assert.equal(out.next, 'DEVICE_BINDING_REQUIRED');
  assert.equal(out.status, 'DEVICE_APPROVAL_BLOCKED');
  assert.equal(out.blockedReason, 'DEVICE_BINDING_REQUIRED');
  assert.equal(out.readyForDeviceApproval, false);
  assert.equal(out.suggestedDeviceId, null);
  assert.equal(out.deviceRequestId, null);
  assert.deepEqual(calls, ['/api/r52/status', '/api/owner-migration/handoff-status']);
  const current = await probeDeviceApprovalHandoff({
    token: TOKEN,
    fetchApi: async (url) => (url === '/api/r52/status' ? { enabled: true } : { turn: 'DEVICE_BINDING_REQUIRED', boundDeviceCount: 0 }),
  });
  assert.equal(current.next, 'DEVICE_BINDING_REQUIRED');
});

test('markOwnerSessionVerified requires live V2.5 session for same Owner', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r548-owner-session-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const sessions = new Map([[TOKEN, { owner: hexAddress(OWNER), expiresAt: Date.now() + 60_000 }]]);
  const svc = createR548Service({
    autoBindOwner: true,
    pinnedOwnerBase58: OWNER,
    signerAddress: SIGNER,
    origin: 'https://example.com',
    storePath: path.join(dir, 'tasks.json'),
    writeWalletConnectionArtifact: () => ({ file: 'memory', fileName: 'x', pack: {} }),
    verifySessionToken: (token) => sessions.get(token) || null,
  });
  const binding = svc.bindPhone({ address: OWNER, chainId: '0xcd8690dc' });
  assert.equal(binding.ownershipVerified, false);
  assert.throws(
    () => svc.markOwnerSessionVerified({ bindingId: binding.bindingId, address: OWNER }),
    { code: 'OWNER_SESSION_REQUIRED' },
  );
  const marked = svc.markOwnerSessionVerified({
    bindingId: binding.bindingId,
    address: OWNER,
    authorization: `Bearer ${TOKEN}`,
  });
  assert.equal(marked.ownershipVerified, true);
  assert.throws(
    () => svc.markOwnerSessionVerified({
      bindingId: binding.bindingId,
      address: 'TKo5BWRSFCgke7smxukkSxB2DoxsWHeKY3',
      authorization: `Bearer ${TOKEN}`,
    }),
    { code: 'OWNER_SESSION_MISMATCH' },
  );
});
