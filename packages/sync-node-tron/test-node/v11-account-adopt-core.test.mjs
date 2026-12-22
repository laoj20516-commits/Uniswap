import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  V11_ADOPT_PINNED_ACCOUNT,
  V11_ADOPT_PINNED_SIGNER,
  assertV11AdoptPins,
  buildV11AdoptedState,
  describeV11CredentialAlignment,
  persistThenCommitAdoption,
  verifyV11AdoptOnChain,
} from '../scripts/v11-account-adopt-core.mjs';
import { writeJsonAtomic } from '../scripts/account-v11-create-core.mjs';

const ORIGIN = 'http://localhost:8792';
const ORIGIN_HASH = '0x2ccd348505918d9387038d5d5ab6a93091709c05e24dec0e0e6aefb1cd5c1a0c';
const RP_ID_HASH = '0x49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763';
const FACTORY_HASH = '0xdc3765b31b8e95630b4d3e5a2e505d234eb31bc5b5ae53191e5ccd4b17ea5f7f';
const IMPL_HASH = '0xd1ce1831a89d351e31574e3470dbb92aeac85b50671f089902730bf10af2704e';
const IMPL_HEX41 = '4144ae70fd088446fc19af38ad1bcb40fccce4140f';
const FACTORY_HEX41 = '414f50217c14999d457e355503b3f23dfbd8560cd7';
const ACCOUNT_HEX41 = '41cb8c3cb9eb50b13f81006b4d9278a2688f260fa3';
const SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

const primary = {
  role: 'primary-windows-hello',
  credentialId: '-AGr1DxF6iP86Us9tCQLr7pzKIlQhPLDXQ1DlDnmz2g',
  qx: '0x44d9bed03021056f4b508014bd32a086a9491a720d544aa630e1e59c652dd90e',
  qy: '0xfd51aa7d98125fb1936e0c978b717f13ae9a2b96215e96f11ba2b5d5c2b654e3',
  signerId: V11_ADOPT_PINNED_SIGNER,
  provedAt: '2026-11-01T01:00:00.000Z',
};

const instance = {
  kind: 'syncnode-account-v11-instance',
  network: 'nile',
  base58: {
    account: V11_ADOPT_PINNED_ACCOUNT,
    factory: 'THCaNoJdvQmjUBGEDrmNgAYxRmhj63UUrU',
  },
  hex41: {
    account: ACCOUNT_HEX41,
    factory: FACTORY_HEX41,
  },
  provenance: { createTxID: 'a'.repeat(64) },
  configVerified: {
    passkeys: [{
      credentialId: primary.credentialId,
      qx: primary.qx,
      qy: primary.qy,
      signerId: primary.signerId,
      origins: [ORIGIN],
    }],
  },
};

const factoryManifest = {
  base58: {
    factory: 'THCaNoJdvQmjUBGEDrmNgAYxRmhj63UUrU',
    implementation: 'TGEMvW42377zjTmt4y8Xt7Snetsko5RM7h',
  },
  hex41: {
    factory: FACTORY_HEX41,
    implementation: IMPL_HEX41,
  },
  runtimeHashes: {
    factory: FACTORY_HASH,
    implementation: IMPL_HASH,
  },
};

const toEvm = (hex41) => '0x' + String(hex41).slice(2).toLowerCase();

function mockChain(overrides = {}) {
  const views = {
    accountImplementation: toEvm(IMPL_HEX41),
    isAccount: true,
    version: 'SyncAccount v1.1-TRON',
    threshold: 1n,
    totalWeight: 1n,
    getSigners: [[V11_ADOPT_PINNED_SIGNER], [2], [1n]],
    p256Key: [primary.qx, primary.qy],
    webAuthnPolicy: [RP_ID_HASH, [ORIGIN_HASH]],
    ...overrides.views,
  };
  return {
    runtimeHash: async (hex41) => {
      if (overrides.runtimeHash) return overrides.runtimeHash(hex41);
      if (hex41 === FACTORY_HEX41) return FACTORY_HASH;
      if (hex41 === IMPL_HEX41) return IMPL_HASH;
      if (hex41 === ACCOUNT_HEX41) return '0x' + '11'.repeat(32);
      return null;
    },
    storageAt: async () => overrides.storageAt ?? toEvm(IMPL_HEX41),
    view: async (_target, _iface, method) => {
      if (!(method in views)) throw Error(`unexpected view ${method}`);
      return views[method];
    },
  };
}

test('assertV11AdoptPins accepts the reviewed TUXU / 0x9ca6 pins', () => {
  const pins = assertV11AdoptPins({ instance, factoryManifest, primary, expectedOrigin: ORIGIN });
  assert.equal(pins.accountBase58, V11_ADOPT_PINNED_ACCOUNT);
  assert.equal(pins.signerId, V11_ADOPT_PINNED_SIGNER);
  assert.equal(pins.factoryBase58, factoryManifest.base58.factory);
  assert.equal(pins.origin, ORIGIN);
  assert.equal(pins.factoryRuntimeHash, FACTORY_HASH);
});

test('assertV11AdoptPins refuses a different account, unproved primary, or non-unique origin', () => {
  assert.throws(() => assertV11AdoptPins({
    instance: { ...instance, base58: { ...instance.base58, account: 'TF2GGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' } },
    factoryManifest,
    primary,
    expectedOrigin: ORIGIN,
  }), /instance account must be/);
  assert.throws(() => assertV11AdoptPins({
    instance,
    factoryManifest,
    primary: { ...primary, provedAt: undefined },
    expectedOrigin: ORIGIN,
  }), /must have completed UV prove/);
  assert.throws(() => assertV11AdoptPins({
    instance: {
      ...instance,
      configVerified: {
        passkeys: [{ ...instance.configVerified.passkeys[0], origins: [ORIGIN, 'http://localhost:9'] }],
      },
    },
    factoryManifest,
    primary,
    expectedOrigin: ORIGIN,
  }), /exactly one WebAuthn origin/);
  assert.throws(() => assertV11AdoptPins({
    instance,
    factoryManifest: { ...factoryManifest, runtimeHashes: undefined },
    primary,
    expectedOrigin: ORIGIN,
  }), /runtimeHashes/);
});

test('buildV11AdoptedState archives prior source and pins spki for signing', () => {
  const pins = assertV11AdoptPins({ instance, factoryManifest, primary, expectedOrigin: ORIGIN });
  const spkiHex = '3059301306072a8648ce3d020106082a8648ce3d03010703420004'
    + primary.qx.slice(2) + primary.qy.slice(2);
  const st = buildV11AdoptedState({
    pins,
    spkiHex,
    chainId: 3448148188,
    archivedFrom: { archivedTo: 'cache/old.json', previousAccount: 'TF2GG…' },
    adoptedAt: '2026-11-01T04:00:00.000Z',
  });
  assert.equal(st.accountSource, 'v11-instance');
  assert.equal(st.account.base58, V11_ADOPT_PINNED_ACCOUNT);
  assert.equal(st.passkey.signerId, V11_ADOPT_PINNED_SIGNER);
  assert.equal(st.passkey.spki, spkiHex.toLowerCase());
  assert.equal(st.archivedPreviousState.previousAccount, 'TF2GG…');
  assert.match(st.note, /archived/);
});

test('verifyV11AdoptOnChain accepts a complete single-P256 account matching pins', async () => {
  const pins = assertV11AdoptPins({ instance, factoryManifest, primary, expectedOrigin: ORIGIN });
  const live = await verifyV11AdoptOnChain({
    chain: mockChain(),
    ACC: {},
    AF: {},
    pins,
    expectedRpIdHash: RP_ID_HASH,
    expectedOriginHash: ORIGIN_HASH,
    implementationSlot: SLOT,
    signerKindP256: 2,
    toEvmFn: toEvm,
  });
  assert.equal(live.accountBase58, V11_ADOPT_PINNED_ACCOUNT);
  assert.equal(live.originHash, ORIGIN_HASH);
});

test('verifyV11AdoptOnChain refuses wrong runtime pin, pubkey, or multi-origin policy', async () => {
  const pins = assertV11AdoptPins({ instance, factoryManifest, primary, expectedOrigin: ORIGIN });
  await assert.rejects(() => verifyV11AdoptOnChain({
    chain: mockChain({ runtimeHash: async (hex41) => (hex41 === FACTORY_HEX41 ? '0xdead' : FACTORY_HASH) }),
    ACC: {},
    AF: {},
    pins,
    expectedRpIdHash: RP_ID_HASH,
    expectedOriginHash: ORIGIN_HASH,
    implementationSlot: SLOT,
    signerKindP256: 2,
    toEvmFn: toEvm,
  }), /factory runtime hash/);
  await assert.rejects(() => verifyV11AdoptOnChain({
    chain: mockChain({ views: { p256Key: ['0x' + '11'.repeat(32), primary.qy] } }),
    ACC: {},
    AF: {},
    pins,
    expectedRpIdHash: RP_ID_HASH,
    expectedOriginHash: ORIGIN_HASH,
    implementationSlot: SLOT,
    signerKindP256: 2,
    toEvmFn: toEvm,
  }), /p256Key/);
  await assert.rejects(() => verifyV11AdoptOnChain({
    chain: mockChain({ views: { webAuthnPolicy: [RP_ID_HASH, [ORIGIN_HASH, '0x' + '22'.repeat(32)]] } }),
    ACC: {},
    AF: {},
    pins,
    expectedRpIdHash: RP_ID_HASH,
    expectedOriginHash: ORIGIN_HASH,
    implementationSlot: SLOT,
    signerKindP256: 2,
    toEvmFn: toEvm,
  }), /exactly one origin/);
});

function adoptFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'v11-adopt-'));
  const stateFile = path.join(dir, 'nile-passkey-state.json');
  const legacy = { version: 1, account: { base58: 'TF2GGlegacy' }, passkey: { signerId: '0x7105' } };
  fs.writeFileSync(stateFile, JSON.stringify(legacy));
  const archivePath = path.join(dir, 'nile-passkey-state.archived-legacy.json');
  const io = {
    copyFile: (from, to) => fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL),
    removeFile: (file) => fs.rmSync(file, { force: true }),
    exists: (file) => fs.existsSync(file),
  };
  return { dir, stateFile, legacy, archivePath, io };
}

test('persistThenCommitAdoption keeps the old working state when the atomic write fails', () => {
  const { dir, stateFile, legacy, archivePath, io } = adoptFixture();
  const memory = { state: legacy, factory: 'legacy-factory' };
  let committed = false;
  try {
    assert.throws(() => persistThenCommitAdoption({
      stateFile,
      nextState: { accountSource: 'v11-instance' },
      writeAtomic: (file, value) => writeJsonAtomic(file, value, {
        fsyncSync: () => { throw Error('simulated fsync failure'); },
      }),
      ...io,
      archivePath,
      commit: () => {
        committed = true;
        memory.state = { accountSource: 'v11-instance' };
        memory.factory = 'v11-factory';
      },
    }), /simulated fsync failure/);
    assert.equal(committed, false);
    assert.deepEqual(memory, { state: legacy, factory: 'legacy-factory' });
    assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), legacy);
    assert.equal(fs.existsSync(archivePath), false);
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('persistThenCommitAdoption archives a copy, persists nextState, then commits memory', () => {
  const { dir, stateFile, legacy, archivePath, io } = adoptFixture();
  const nextState = { accountSource: 'v11-instance', account: { base58: V11_ADOPT_PINNED_ACCOUNT } };
  const order = [];
  try {
    const out = persistThenCommitAdoption({
      stateFile,
      nextState,
      writeAtomic: (file, value) => { order.push('write'); writeJsonAtomic(file, value); },
      ...io,
      archivePath,
      commit: () => {
        order.push('commit');
        assert.deepEqual(JSON.parse(fs.readFileSync(stateFile, 'utf8')), nextState);
      },
    });
    assert.deepEqual(order, ['write', 'commit']);
    assert.equal(out.archivedTo, archivePath);
    assert.deepEqual(JSON.parse(fs.readFileSync(archivePath, 'utf8')), legacy);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('describeV11CredentialAlignment reports aligned when registration matches working Passkey', () => {
  const out = describeV11CredentialAlignment({
    primary,
    workingPasskey: { signerId: primary.signerId, credentialId: primary.credentialId },
    workingAccountBase58: V11_ADOPT_PINNED_ACCOUNT,
  });
  assert.equal(out.credentialsAligned, true);
  assert.equal(out.credentialsMismatch, false);
  assert.equal(out.warning, null);
  assert.equal(out.registrationCredential.signerId, primary.signerId);
  assert.equal(out.workingCredential.signerId, primary.signerId);
  assert.equal(out.workingCredential.account, V11_ADOPT_PINNED_ACCOUNT);
});

test('describeV11CredentialAlignment warns on mismatch without preferring either side', () => {
  const out = describeV11CredentialAlignment({
    primary: {
      ...primary,
      signerId: '0xcf0e84e743fd5db4691f3e35bb52de20375abe8485c1b45330ec3375ba2ed54f',
      credentialId: 'aaCtJJHqkNTyLhUKMqVoTm0VV3sl_WJJb07YyKCbDvA',
    },
    workingPasskey: { signerId: V11_ADOPT_PINNED_SIGNER, credentialId: primary.credentialId },
    workingAccountBase58: V11_ADOPT_PINNED_ACCOUNT,
  });
  assert.equal(out.credentialsAligned, false);
  assert.equal(out.credentialsMismatch, true);
  assert.match(out.warning, /不会自动替换/);
  assert.match(out.warning, /工作账户凭据/);
  assert.equal(out.registrationCredential.signerId.startsWith('0xcf0e'), true);
  assert.equal(out.workingCredential.signerId, V11_ADOPT_PINNED_SIGNER);
});
