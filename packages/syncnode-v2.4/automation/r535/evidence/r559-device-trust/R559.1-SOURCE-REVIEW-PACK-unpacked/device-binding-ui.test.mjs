import assert from 'node:assert/strict';
import test from 'node:test';
import {
  summarizeDeviceBindingStatus,
  readStoredPairedDeviceId,
  rememberCandidateDeviceId,
  clearCandidateDeviceId,
  discardUnpairedCandidateDeviceId,
  pickBindCandidateFromInventory,
  describeNoEligibleBindCandidateZh,
  describeLocalPairing,
  formatVaultStatusZh,
  redactSecretsForDisplay,
  buildDeviceStatusDiagnosis,
  buildDeviceTrustChecks,
  startDeviceBinding,
  commitDeviceBinding,
  runAutoDeviceBindFlow,
  describeAutoBindFailure,
  runAutoAccountVaultInitFlow,
  runAccountV3DepositFlow,
  ensureBrowserDeviceBoundForDeposit,
  autoEnrollBrowserDeviceFromPairingImage,
  startDeviceUnbind,
  commitDeviceUnbind,
} from '../../../web/pwa/device-binding-ui.js';

test('summarizeDeviceBindingStatus marks DEVICE_BINDING_REQUIRED when unbound', () => {
  const s = summarizeDeviceBindingStatus({
    turn: 'DEVICE_BINDING_REQUIRED',
    boundDeviceCount: 0,
    deviceBindingStatus: 'DEVICE_BINDING_REQUIRED',
    vaultOwnerMatchesSession: false,
    vaultIntegrityVerified: false,
    depositReady: false,
  }, { address: 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg', r52Enabled: true });
  assert.equal(s.bindingRequired, true);
  assert.equal(s.layers.walletConnected, true);
  assert.equal(s.layers.deviceBound, false);
  assert.equal(s.layers.tradeAuthorization, false);
  assert.equal(s.vaultOwnerMatchesSession, false);
  assert.equal(s.vaultIntegrityVerified, false);
  assert.equal(s.PRODUCTION_E2E_SUCCESS, false);
});

test('summarizeDeviceBindingStatus clears bindingRequired when boundDeviceCount > 0', () => {
  const s = summarizeDeviceBindingStatus({
    turn: 'PHONE_APPROVE',
    boundDeviceCount: 1,
    deviceBindingStatus: 'BOUND',
    vaultOwnerMatchesSession: true,
    vaultIntegrityVerified: false,
    depositReady: true,
  }, { address: 'TOwner', readyForDeviceApproval: true });
  assert.equal(s.bindingRequired, false);
  assert.equal(s.depositReadyClaim, true);
  // R5.59 K04: depositReady claim without integrity → INCONSISTENT; not auto-trusted
  assert.equal(s.DEVICE_TRUST_STATUS, 'INCONSISTENT');
  assert.equal(s.layers.deviceBound, false);
  assert.equal(s.depositReady, false);
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
  assert.equal(s.readyForDeviceApproval, false);
});

test('summarizeDeviceBindingStatus keeps BOUND layer when deposit not falsely claimed ready', () => {
  const s = summarizeDeviceBindingStatus({
    turn: 'PHONE_APPROVE',
    boundDeviceCount: 1,
    deviceBindingStatus: 'BOUND',
    vaultOwnerMatchesSession: true,
    vaultIntegrityVerified: false,
    depositReady: false,
  }, { address: 'TOwner', readyForDeviceApproval: true });
  assert.equal(s.bindingRequired, false);
  assert.equal(s.DEVICE_TRUST_STATUS, 'BOUND');
  assert.equal(s.layers.deviceBound, true);
  assert.equal(s.depositReady, false);
  assert.equal(s.DEVICE_TRUST_VERIFIED, false);
  assert.equal(s.readyForDeviceApproval, true);
});

test('readStoredPairedDeviceId only accepts 64-hex', () => {
  const mem = {
    store: { 'syncnode-device-id': 'ab'.repeat(32) },
    getItem(k) { return this.store[k] || null; },
  };
  assert.equal(readStoredPairedDeviceId(mem), 'ab'.repeat(32));
  mem.store['syncnode-device-id'] = 'not-a-device';
  assert.equal(readStoredPairedDeviceId(mem), null);
});

test('rememberCandidateDeviceId stores session candidate without inventing ids', () => {
  const mem = {
    store: {},
    getItem(k) { return this.store[k] ?? null; },
    setItem(k, v) { this.store[k] = String(v); },
    removeItem(k) { delete this.store[k]; },
  };
  assert.equal(rememberCandidateDeviceId('short', mem), null);
  const id = 'ef'.repeat(32);
  assert.equal(rememberCandidateDeviceId(id, mem), id);
  assert.equal(readStoredPairedDeviceId(mem), id);
  assert.ok(mem.store['syncnode-device-session']);
  const session = JSON.parse(mem.store['syncnode-device-session']);
  assert.equal(session.purpose, 'CANDIDATE_DEVICE_ID');
  assert.equal(clearCandidateDeviceId(mem), true);
  assert.equal(readStoredPairedDeviceId(mem), null);
  assert.equal(mem.store['syncnode-device-session'], undefined);
});

test('discardUnpairedCandidateDeviceId only clears when unpaired evidence exists', () => {
  const mem = {
    store: {},
    getItem(k) { return this.store[k] ?? null; },
    setItem(k, v) { this.store[k] = String(v); },
    removeItem(k) { delete this.store[k]; },
  };
  const stale = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
  const valid = 'aa'.repeat(32);
  rememberCandidateDeviceId(stale, mem);
  assert.equal(
    discardUnpairedCandidateDeviceId({ deviceId: stale, pairedOnRelay: true, storage: mem }).discarded,
    false,
  );
  assert.equal(readStoredPairedDeviceId(mem), stale);
  assert.equal(
    discardUnpairedCandidateDeviceId({ deviceId: stale, pairedOnRelay: false, storage: mem }).discarded,
    true,
  );
  assert.equal(readStoredPairedDeviceId(mem), null);
  rememberCandidateDeviceId(stale, mem);
  assert.equal(
    discardUnpairedCandidateDeviceId({
      deviceId: stale,
      inventory: [{ deviceId: valid }],
      storage: mem,
    }).discarded,
    true,
  );
  assert.equal(readStoredPairedDeviceId(mem), null);
  rememberCandidateDeviceId(valid, mem);
  assert.equal(
    discardUnpairedCandidateDeviceId({
      deviceId: valid,
      inventory: [{ deviceId: valid }],
      storage: mem,
    }).discarded,
    false,
  );
  assert.equal(readStoredPairedDeviceId(mem), valid);
  assert.equal(describeLocalPairing(mem).pairedLocally, true);
});

test('pickBindCandidateFromInventory prefers unbound p256 with pubkey over bound phones', () => {
  const lab = 'fe'.repeat(32);
  const phone = 'ab'.repeat(32);
  assert.equal(
    pickBindCandidateFromInventory([
      { deviceId: phone, deviceType: 'p256', hasPublicKey: true, boundToThisOwner: true },
      { deviceId: lab, deviceType: 'p256', hasPublicKey: true, boundToThisOwner: false, hasAnyOwnerBinding: false },
    ]),
    lab,
  );
  assert.equal(pickBindCandidateFromInventory([{ deviceId: phone, boundToThisOwner: true }]), null);
});

test('pickBindCandidateFromInventory excludes devices bound to any other owner', () => {
  const free = '11'.repeat(32);
  const otherOwner = '22'.repeat(32);
  assert.equal(
    pickBindCandidateFromInventory([
      {
        deviceId: otherOwner,
        deviceType: 'p256',
        hasPublicKey: true,
        boundToThisOwner: false,
        hasAnyOwnerBinding: true,
      },
      {
        deviceId: free,
        deviceType: 'p256',
        hasPublicKey: true,
        boundToThisOwner: false,
        hasAnyOwnerBinding: false,
      },
    ]),
    free,
  );
  assert.equal(
    pickBindCandidateFromInventory([
      {
        deviceId: otherOwner,
        deviceType: 'p256',
        hasPublicKey: true,
        boundToThisOwner: false,
        hasAnyOwnerBinding: true,
      },
    ]),
    null,
  );
});

test('discardUnpairedCandidateDeviceId never returns a replacement candidate', () => {
  const mem = {
    store: {},
    getItem(k) { return this.store[k] ?? null; },
    setItem(k, v) { this.store[k] = String(v); },
    removeItem(k) { delete this.store[k]; },
  };
  const stale = '37331fdea4d9b8c1ebc28ac4827519fda494d09741dacf28ccb53c10b752d898';
  const other = 'aa'.repeat(32);
  rememberCandidateDeviceId(stale, mem);
  const out = discardUnpairedCandidateDeviceId({
    deviceId: stale,
    pairedOnRelay: false,
    inventory: [{ deviceId: other, hasAnyOwnerBinding: false, boundToThisOwner: false }],
    storage: mem,
  });
  assert.equal(out.discarded, true);
  assert.equal(out.deviceId, stale);
  assert.equal('replacement' in out, false);
  assert.equal(readStoredPairedDeviceId(mem), null);
  assert.notEqual(pickBindCandidateFromInventory([
    { deviceId: other, boundToThisOwner: false, hasAnyOwnerBinding: false, hasPublicKey: true, deviceType: 'p256' },
  ]), stale);
});

test('startDeviceBinding posts options with session token and rejects bad deviceId', async () => {
  const calls = [];
  await assert.rejects(
    () => startDeviceBinding({ fetchApi: async () => ({}), token: 't', deviceId: 'short' }),
    /deviceId|DEVICE_ID/,
  );
  const out = await startDeviceBinding({
    token: 'tok',
    deviceId: 'cd'.repeat(32),
    fetchApi: async (url, init) => {
      calls.push({ url, init });
      return { bindingId: 'b1', deviceRequestId: 'r1', deviceId: 'cd'.repeat(32) };
    },
  });
  assert.equal(out.bindingId, 'b1');
  assert.equal(calls[0].url, '/api/device-binding/options');
  assert.match(calls[0].init.headers.authorization, /^Bearer tok$/);
  assert.equal(JSON.parse(calls[0].init.body).deviceId, 'cd'.repeat(32));
});

test('describeAutoBindFailure distinguishes unpaired from approval timeout', () => {
  const unpaired = describeAutoBindFailure({ code: 'DEVICE_NOT_PAIRED', message: 'Device is not paired' });
  assert.equal(unpaired.code, 'DEVICE_NOT_PAIRED');
  assert.equal(unpaired.stage, 'PAIRING_LOOKUP');
  assert.match(unpaired.userMessage, /≠ 持有人拒绝/);
  assert.match(unpaired.userMessage, /≠ 审批超时/);
  assert.doesNotMatch(unpaired.userMessage, /lab host 未批准或超时/);

  const timeout = describeAutoBindFailure({
    code: 'DEVICE_APPROVAL_TIMEOUT',
    message: 'Timed out waiting for DeviceApproval',
  });
  assert.equal(timeout.stage, 'HOLDER_APPROVAL_WAIT');
  assert.match(timeout.userMessage, /等待持有人批准超时/);
  assert.match(timeout.userMessage, /≠ 未配对/);
});

test('runAutoDeviceBindFlow starts then commits after approval', async () => {
  const id = 'fe'.repeat(32);
  let commits = 0;
  const phases = [];
  const out = await runAutoDeviceBindFlow({
    token: 'tok',
    deviceId: id,
    waitMs: 5_000,
    intervalMs: 10,
    onStatus: (ev) => phases.push(ev.phase),
    fetchApi: async (url) => {
      if (url === '/api/device-binding/options') {
        return {
          bindingId: 'b1',
          deviceRequestId: 'r1',
          labHostApproval: { ok: true },
        };
      }
      if (String(url).includes('/commit')) {
        commits += 1;
        if (commits === 1) {
          const err = new Error('not approved');
          err.code = 'DEVICE_APPROVAL_REQUIRED';
          throw err;
        }
        return { bound: true, deviceId: id };
      }
      throw new Error('unexpected ' + url);
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.committed.bound, true);
  assert.ok(phases.includes('bind-start'));
  assert.ok(phases.includes('bind-commit'));
  assert.equal(commits, 2);
});

test('commitDeviceBinding requires ids and posts commit', async () => {
  await assert.rejects(
    () => commitDeviceBinding({ fetchApi: async () => ({}), token: 't', bindingId: '', deviceRequestId: 'r' }),
    /bindingId/,
  );
  const calls = [];
  await commitDeviceBinding({
    token: 'tok',
    bindingId: 'bind-1',
    deviceRequestId: 'req-1',
    fetchApi: async (url, init) => {
      calls.push({ url, init });
      return { bound: true };
    },
  });
  assert.equal(calls[0].url, '/api/device-binding/bind-1/commit');
  assert.equal(JSON.parse(calls[0].init.body).deviceRequestId, 'req-1');
});

test('describeLocalPairing reports missing vs present deviceId', () => {
  const empty = { getItem() { return null; } };
  const missing = describeLocalPairing(empty);
  assert.equal(missing.pairedLocally, false);
  assert.match(missing.label, /未记录配对/);

  const mem = {
    store: { 'syncnode-device-id': 'ab'.repeat(32) },
    getItem(k) { return this.store[k] || null; },
  };
  const present = describeLocalPairing(mem);
  assert.equal(present.pairedLocally, true);
  assert.equal(present.deviceId, 'ab'.repeat(32));
  assert.match(present.label, /已记录配对/);
});

test('formatVaultStatusZh uses Chinese for mismatch and unverified integrity', () => {
  const zh = formatVaultStatusZh({
    vaultConfigured: true,
    vaultOwnerMatchesSession: false,
    vaultIntegrityVerified: false,
    depositReady: false,
    readyForDeviceApproval: false,
    r52Enabled: true,
  });
  assert.match(zh.vaultLine, /已配置/);
  assert.match(zh.vaultLine, /不匹配/);
  assert.match(zh.vaultLine, /尚未验证/);
  assert.equal(zh.vaultOk, false);
  assert.match(zh.depositLine, /存入就绪/);
});

test('formatVaultStatusZh distinguishes not-configured from wrong-owner vault', () => {
  const zh = formatVaultStatusZh({
    vaultConfigured: false,
    vaultOwnerMatchesSession: false,
    vaultIntegrityVerified: false,
    depositReady: false,
    readyForDeviceApproval: false,
    r52Enabled: true,
  });
  assert.match(zh.vaultLine, /未配置/);
  assert.match(zh.vaultLine, /尚无本账户金库/);
  assert.doesNotMatch(zh.vaultLine, /会话账户 ≠ 金库所有者/);
  assert.match(zh.depositLine, /≠ 浏览器设备已绑定/);
});

test('runAutoAccountVaultInitFlow blocks when V3 deposit missing', async () => {
  const out = await runAutoAccountVaultInitFlow({
    token: 'tok',
    deviceId: 'fe'.repeat(32),
    fetchApi: async (url) => {
      if (url === '/api/account-vault/status') {
        return { configured: false, backupReady: false, backupHash: null };
      }
      throw new Error('unexpected ' + url);
    },
  });
  assert.equal(out.ok, false);
  assert.equal(out.code, 'ACCOUNT_V3_DEPOSIT_REQUIRED');
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('autoEnrollBrowserDeviceFromPairingImage decodes pairing image and enrolls', async () => {
  const id = 'cd'.repeat(32);
  const out = await autoEnrollBrowserDeviceFromPairingImage({
    pageOrigin: 'https://example.test',
    fetchPairingImageFn: async () => new Blob(['png']),
    decodeQrImageFn: async () => JSON.stringify({
      origin: 'https://example.test',
      code: 'A'.repeat(43),
      workflowOrigin: 'https://example.test',
    }),
    acceptPairingScanFn: (text, origin) => ({
      stop: true,
      pairing: { origin, code: 'A'.repeat(43), workflowOrigin: origin },
    }),
    enrollWithPairingCodeFn: async () => ({ deviceId: id, alreadyEnrolled: false }),
  });
  assert.equal(out.ok, true);
  assert.equal(out.deviceId, id);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('ensureBrowserDeviceBoundForDeposit auto-enrolls when missing from inventory then binds', async () => {
  const id = 'ab'.repeat(32);
  let diagCalls = 0;
  const out = await ensureBrowserDeviceBoundForDeposit({
    token: 'tok',
    loadDevice: async () => ({ deviceId: id }),
    autoEnrollFn: async () => ({ ok: true, deviceId: id, alreadyEnrolled: false }),
    pollApprovalFn: async () => ({
      id: 'r1',
      deviceId: id,
      ownerAddress: '41aa',
      workflowId: 'w1',
      planHash: 'ph',
      nonce: 'n',
      expiresAt: Date.now() + 60_000,
    }),
    approvePlanFn: async () => ({ ok: true }),
    fetchApi: async (url) => {
      if (String(url).startsWith('/api/device-binding/diagnostics')) {
        diagCalls += 1;
        if (diagCalls === 1) {
          return { inventory: [], candidate: null };
        }
        return {
          inventory: [{ deviceId: id, boundToThisOwner: false, hasPublicKey: true }],
          candidate: { boundToThisOwner: false, pairedOnRelay: true },
        };
      }
      if (url === '/api/device-binding/options') {
        return { bindingId: 'b1', deviceRequestId: 'r1' };
      }
      if (String(url).includes('/commit')) {
        return { bound: true, deviceId: id };
      }
      throw new Error('unexpected ' + url);
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.enrolledJustNow, true);
  assert.equal(out.alreadyBound, false);
  assert.equal(out.deviceId, id);
});

test('ensureBrowserDeviceBoundForDeposit refuses orphan bound-without-relay (F06)', async () => {
  const id = '388429ae2622048ca0688c8afd0e99af7f913b24585261cb48cfd7129fe39277';
  await assert.rejects(
    () => ensureBrowserDeviceBoundForDeposit({
      token: 'tok',
      loadDevice: async () => ({ deviceId: id }),
      fetchApi: async (url) => {
        if (String(url).startsWith('/api/device-binding/diagnostics')) {
          return {
            DEVICE_TRUST_STATUS: 'INCONSISTENT',
            DEPOSIT_DEVICE_READY: false,
            classification: { orphanBoundCount: 1 },
            inventory: [{
              deviceId: id,
              boundToThisOwner: true,
              hasPublicKey: false,
              pairedOnRelay: false,
              classification: 'ORPHAN_BOUND',
            }],
            candidate: { boundToThisOwner: true, pairedOnRelay: false, classification: 'ORPHAN_BOUND' },
          };
        }
        throw new Error('unexpected ' + url);
      },
    }),
    (err) => err && err.code === 'DEVICE_TRUST_INCONSISTENT',
  );
});

test('ensureBrowserDeviceBoundForDeposit binds unpaired-to-owner browser device with self approval', async () => {
  const id = 'ab'.repeat(32);
  const out = await ensureBrowserDeviceBoundForDeposit({
    token: 'tok',
    loadDevice: async () => ({ deviceId: id }),
    pollApprovalFn: async () => ({
      id: 'r1',
      deviceId: id,
      ownerAddress: '41aa',
      workflowId: 'w1',
      planHash: 'ph',
      nonce: 'n',
      expiresAt: Date.now() + 60_000,
    }),
    approvePlanFn: async () => ({ ok: true }),
    fetchApi: async (url) => {
      if (String(url).startsWith('/api/device-binding/diagnostics')) {
        return {
          inventory: [{ deviceId: id, boundToThisOwner: false, hasPublicKey: true }],
          candidate: { boundToThisOwner: false, pairedOnRelay: true },
        };
      }
      if (url === '/api/device-binding/options') {
        return { bindingId: 'b1', deviceRequestId: 'r1' };
      }
      if (String(url).includes('/commit')) {
        return { bound: true, deviceId: id };
      }
      throw new Error('unexpected ' + url);
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.alreadyBound, false);
  assert.equal(out.deviceId, id);
});

test('runAccountV3DepositFlow refuses without consent and wrong-owner V3', async () => {
  await assert.rejects(
    () => runAccountV3DepositFlow({
      fetchApi: async () => ({}),
      token: 't',
      workflowOrigin: 'https://example.test',
      keystoreText: '{}',
      password: 'x',
      consent: false,
    }),
    /consent/i,
  );
  await assert.rejects(
    () => runAccountV3DepositFlow({
      fetchApi: async () => ({}),
      token: 't',
      workflowOrigin: 'https://example.test',
      keystoreText: '{"version":3}',
      password: 'x',
      expectedOwnerBase58: 'TOwnerA',
      consent: true,
      validateV3Fn: () => ({ address: 'TOwnerB' }),
      matchesOwnerFn: () => false,
    }),
    /不属于当前会话/,
  );
});

test('runAccountV3DepositFlow deposits then runs InitializeOnly', async () => {
  const out = await runAccountV3DepositFlow({
    token: 'tok',
    workflowOrigin: 'https://example.test',
    keystoreText: '{"version":3}',
    password: 'secret',
    expectedOwnerBase58: 'TOwnerA',
    consent: true,
    initDeviceId: 'fe'.repeat(32),
    validateV3Fn: () => ({ address: 'TOwnerA' }),
    matchesOwnerFn: () => true,
    sha256HexOfTextFn: async () => 'aa'.repeat(32),
    ensureBoundFn: async () => ({ ok: true, deviceId: 'ab'.repeat(32), alreadyBound: true }),
    depositKeystoreFn: async () => ({ deposited: true }),
    runInitFn: async () => ({ ok: true, alreadyConfigured: false }),
    fetchApi: async () => ({}),
  });
  assert.equal(out.ok, true);
  assert.equal(out.deposit.ok, true);
  assert.equal(out.init.ok, true);
  assert.equal(out.PRODUCTION_E2E_SUCCESS, false);
});

test('runAutoAccountVaultInitFlow issues then commits after approval', async () => {
  const id = 'fe'.repeat(32);
  const migration = {
    id: 'mig-1',
    purpose: 'SyncNode.V25.OwnerKeyMigration.InitializeOnly',
    ownerAddress: '41aabb',
    nonce: 'n1',
  };
  let polls = 0;
  const out = await runAutoAccountVaultInitFlow({
    token: 'tok',
    deviceId: id,
    waitMs: 5_000,
    intervalMs: 10,
    canonicalJson: (v) => JSON.stringify(v),
    sha256Hex: async () => 'ab'.repeat(32),
    fetchApi: async (url) => {
      if (url === '/api/account-vault/status') {
        return { configured: false, backupReady: true, backupHash: 'cd'.repeat(32) };
      }
      if (url === '/api/account-vault/migration/options') {
        return {
          migration,
          deviceRequestId: 'req-1',
          labHostApproval: { ok: true },
        };
      }
      if (String(url).includes('/device/')) {
        polls += 1;
        return { approved: polls >= 2 };
      }
      if (String(url).includes('/commit')) {
        return { configured: true };
      }
      throw new Error('unexpected ' + url);
    },
  });
  assert.equal(out.ok, true);
  assert.equal(out.committed.configured, true);
  assert.ok(polls >= 2);
});

test('buildDeviceStatusDiagnosis separates local missing id from server paired-not-bound', () => {
  const d = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    server: {
      registry: { pairedDeviceCount: 12 },
      session: { boundDeviceCount: 0 },
      distinctions: { serverPairedButNotBoundToSession: true },
      candidate: null,
    },
  });
  assert.equal(d.deviceIdIsNotProofOfAuthority, true);
  assert.equal(d.serverPairedButNotBoundToSession, true);
  assert.equal(d.checks.find((c) => c.id === 'G4-01').status, 'warn');
  assert.equal(d.checks.find((c) => c.id === 'G4-04').status, 'fail');
  assert.match(d.summaryZh, /配对存在但未绑定本账户（P02/);
  assert.equal(d.currentCandidate, null);
  assert.equal(d.historicalCandidate, null);
});

test('buildDeviceStatusDiagnosis labels server.candidate as historical when session empty', () => {
  const stalePreview = '37331fde…52d898';
  const d = buildDeviceStatusDiagnosis({
    local: { pairedLocally: false, deviceId: null, deviceSessionPresent: false, label: 'x' },
    candidateDeviceId: null,
    server: {
      registry: { pairedDeviceCount: 14 },
      session: { boundDeviceCount: 0 },
      distinctions: { serverPairedButNotBoundToSession: true },
      inventory: [
        {
          deviceId: 'aa'.repeat(32),
          boundToThisOwner: false,
          hasAnyOwnerBinding: true,
          hasPublicKey: true,
          deviceType: 'p256',
        },
      ],
      candidate: {
        deviceIdPreview: stalePreview,
        pairedOnRelay: false,
        credential: null,
      },
    },
  });
  assert.equal(d.currentCandidate, null);
  assert.equal(d.historicalCandidate?.deviceIdPreview, stalePreview);
  assert.equal(d.autoCandidateCount, 0);
  assert.match(d.checks.find((c) => c.id === 'G4-05').detail, /历史候选/);
  assert.doesNotMatch(d.checks.find((c) => c.id === 'G4-05').detail, /^候选 /);
});

test('describeNoEligibleBindCandidateZh distinguishes owned inventory from empty list', () => {
  assert.match(
    describeNoEligibleBindCandidateZh({ pairedDeviceCount: 14, autoCandidateCount: 0 }),
    /14台已配对设备/,
  );
  assert.doesNotMatch(
    describeNoEligibleBindCandidateZh({ pairedDeviceCount: 14, autoCandidateCount: 0 }),
    /清单为空/,
  );
  assert.match(
    describeNoEligibleBindCandidateZh({ pairedDeviceCount: 0, autoCandidateCount: 0 }),
    /清单为空/,
  );
});

test('buildDeviceTrustChecks keeps binding/integrity unverified and records reject evidence', () => {
  const trust = buildDeviceTrustChecks({
    server: {
      inventory: [
        { deviceId: 'ab'.repeat(32), deviceIdPreview: 'abab…abab', hasPublicKey: true, boundToThisOwner: false, hasAnyOwnerBinding: true },
      ],
      keyVault: {
        globalConfigured: true,
        globalOwnerMatchesSession: false,
        accountVaultConfigured: false,
        accountVaultIsLegacy: false,
        accountVaultStructuralOk: true,
        vaultIntegrityVerified: false,
        integrityNote: 'structural only',
      },
    },
    preflightUnauthorized: { canStartBinding: false, code: 'DEVICE_NOT_PAIRED' },
    preflight: { canStartBinding: true, code: null },
  });
  assert.equal(trust.DEVICE_BINDING_VERIFIED, false);
  assert.equal(trust.KEYVAULT_INTEGRITY, false);
  assert.equal(trust.KEYVAULT_OWNER_MATCH, false);
  assert.equal(trust.checks.find((c) => c.id === 'G5-04').status, 'fail');
  assert.equal(trust.checks.find((c) => c.id === 'G5-05').status, 'pass');
  // Account vault not configured + global belongs elsewhere → warn「未配置」, not「错户已配」.
  assert.equal(trust.checks.find((c) => c.id === 'G5-07').status, 'warn');
  assert.match(trust.checks.find((c) => c.id === 'G5-07').detail, /未配置/);
  assert.doesNotMatch(trust.summaryZh, /KeyVault=不匹配|KeyVault归属=不匹配/);
  assert.match(trust.summaryZh, /本账户未配置/);
  assert.equal(trust.checks.find((c) => c.id === 'G5-08').status, 'warn');
  assert.match(trust.checks.find((c) => c.id === 'G5-08').detail, /未配置/);
});

test('buildDeviceTrustChecks passes G5-04/G5-06 when inventory shows bound device', () => {
  const trust = buildDeviceTrustChecks({
    server: {
      inventory: [
        {
          deviceId: 'fe'.repeat(32),
          deviceIdPreview: 'fefe…fefe',
          hasPublicKey: true,
          boundToThisOwner: true,
          hasAnyOwnerBinding: true,
        },
      ],
      keyVault: {
        globalConfigured: true,
        globalOwnerMatchesSession: false,
        accountVaultConfigured: false,
        accountVaultIsLegacy: false,
        accountVaultStructuralOk: true,
        vaultIntegrityVerified: false,
        integrityNote: 'NOT_CONFIGURED',
      },
      session: { boundDeviceCount: 1 },
    },
  });
  assert.equal(trust.checks.find((c) => c.id === 'G5-03').status, 'pass');
  assert.equal(trust.checks.find((c) => c.id === 'G5-04').status, 'pass');
  assert.equal(trust.checks.find((c) => c.id === 'G5-06').status, 'pass');
  assert.equal(trust.DEVICE_BINDING_VERIFIED, false);
});

test('redactSecretsForDisplay masks ownerSession.token', () => {
  const out = redactSecretsForDisplay({
    path: 'OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED',
    ownerSession: { token: 'V9uFeqUh5jlqiYxp1IITuFsROP0fMady_fvDFUt-Ss', ownershipVerified: true },
  });
  assert.equal(out.path, 'OWNER_SESSION_VERIFIED_DEVICE_BINDING_REQUIRED');
  assert.equal(out.ownerSession.ownershipVerified, true);
  assert.match(out.ownerSession.token, /^V9uF…\[REDACTED,len=\d+\]$/);
  assert.doesNotMatch(out.ownerSession.token, /fvDFUt/);
});

test('unbind commit refuses without confirm:true', async () => {
  await assert.rejects(
    () => commitDeviceUnbind({
      fetchApi: async () => ({}),
      token: 't',
      unbindId: 'u1',
      deviceId: 'ab'.repeat(32),
      ownerAddress: 'TOwner',
      confirm: false,
    }),
    /confirm/,
  );
  const calls = [];
  await startDeviceUnbind({
    token: 'tok',
    deviceId: 'ef'.repeat(32),
    fetchApi: async (url, init) => {
      calls.push({ url, init });
      return { unbindId: 'u1', confirmWith: { deviceId: 'ef'.repeat(32), ownerAddress: 'T', confirm: true } };
    },
  });
  assert.equal(calls[0].url, '/api/device-binding/unbind/options');
});
