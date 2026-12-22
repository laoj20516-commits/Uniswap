import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { ethers } from 'ethers';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { KEY_FILE_NAME, VAULT_FILE_NAME, VAULT_STAGING_FILE_NAME, base58FromHex41 } from '../scripts/local-wallet-keyfile.mjs';
import { ENV_KEY_FILE, ENV_OWNER, ENV_VAULT_FILE, ENV_VAULT_ID, readEnvText } from '../scripts/local-wallet-config.mjs';
import { assessSetupImportGate, bootstrapLocalWalletIdentity, inspectLocalWalletIdentity, readProgress } from '../scripts/local-wallet-setup.mjs';
import {
  assessVaultSetupGate,
  buildVaultStaging,
  commitVaultSetup,
  newVaultId,
  vaultPathsFor,
} from '../scripts/local-wallet-setup-vault.mjs';
import { startSetupVaultWeb, vaultSetupPublicOrigin } from '../scripts/local-wallet-setup-vault-web.mjs';
import { SETUP_CSRF_HEADER, SETUP_SESSION_COOKIE } from '../scripts/local-wallet-setup-web.mjs';
import * as webVault from '../scripts/local-wallet-vault-browser.mjs';
import * as nodeVault from '../scripts/local-wallet-vault.mjs';
import {
  SETUP_PROOF_PURPOSE,
  buildSetupProofMessage,
  ownerOfPrivateKey,
  parseSetupProofMessage,
  recoverSetupProofSigner,
  signSetupProof,
  signSetupProofChecked,
} from '../scripts/local-wallet-vault-setup-proof.mjs';
import { A, B, KEY_A, NILE_CHAIN_ID, accountOf, toAddress } from './helpers/native-harness.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';
import { createSoftAuthenticator, softWebAuthnHooks } from './helpers/soft-webauthn.mjs';

/** Harness key A (synthetic, 0x11…11) in temp directories only. */
const TEST_KEY = KEY_A.privateKey.slice(2);
const OTHER_KEY = '22'.repeat(32);
const A58 = base58FromHex41(A);
const BASE_ENV = '# keep\r\nTRONGRID_API_KEY=keep-me\r\n';
const deriveOwner = (hex) => ownerOfPrivateKey(ethers, hex);
const hexOf = (u8) => Buffer.from(u8).toString('hex');

function fixture(t, { env = BASE_ENV, rpID = 'localhost', origin = 'http://localhost' } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-setup-vault-'));
  const opened = [];
  const sessions = [];
  t.after(async () => {
    for (const s of sessions) await s.close().catch(() => {});
    for (const close of opened) {
      try { close(); } catch { /* already */ }
    }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const f = {
    root,
    sessions,
    envFile: path.join(root, 'tron-policy', '.env'),
    repoRoot: path.join(root, 'repo'),
    keyDir: path.join(root, 'private', 'local-wallet'),
    dbFile: path.join(root, 'cache', 'sponsor.sqlite'),
    progressFile: path.join(root, 'cache', 'local-wallet-setup.json'),
    initTokenFile: path.join(root, 'cache', 'local-wallet-init-token.txt'),
    accounts: { [A]: accountOf(A) },
    acl: fakeAcl(),
    authenticator: createSoftAuthenticator({ prf: true }),
    seenOrigins: [],
  };
  fs.mkdirSync(path.dirname(f.envFile), { recursive: true });
  fs.mkdirSync(f.repoRoot, { recursive: true });
  if (env !== null) fs.writeFileSync(f.envFile, env);
  f.chain = { assertChain: async () => NILE_CHAIN_ID, getAccount: async (hex41) => structuredClone(f.accounts[hex41] ?? {}) };
  f.openStores = (file) => {
    const sponsor = openSponsorStore({ file });
    const lw = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
    let closed = false;
    const close = () => { if (!closed) { closed = true; sponsor.close(); } };
    opened.push(close);
    return { lw, sponsor, close };
  };
  f.withStore = (fn) => {
    const s = f.openStores(f.dbFile);
    try { return fn(s.lw); } finally { s.close(); }
  };
  const soft = softWebAuthnHooks(f.authenticator, { origin, rpID });
  f.webauthn = {
    ...soft,
    verifyRegistrationResponse: (o) => { f.seenOrigins.push(o.expectedOrigin); return soft.verifyRegistrationResponse(o); },
    verifyAuthenticationResponse: (o) => { f.seenOrigins.push(o.expectedOrigin); return soft.verifyAuthenticationResponse(o); },
  };
  return f;
}

async function start(f, extra = {}) {
  const session = await startSetupVaultWeb({
    envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, progressFile: f.progressFile, keyDir: f.keyDir,
    chain: f.chain, expectedChainId: NILE_CHAIN_ID, acl: f.acl, openStores: f.openStores,
    openBrowser: null, ttlMs: 60_000, webauthn: f.webauthn, ...extra,
  });
  f.sessions.push(session);
  return session;
}

function request(session, { method = 'GET', path: p = '/setup', headers = {}, body = null } = {}) {
  const payload = body == null ? null : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body), 'utf8');
  return new Promise((resolve, reject) => {
    const req = http.request({
      host: '127.0.0.1',
      port: session.port,
      path: p,
      method,
      headers: {
        host: session.origin.startsWith('https:') ? new URL(session.origin).host : `localhost:${session.port}`,
        ...(payload ? { 'content-type': 'application/json', 'content-length': payload.length } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let json = null;
        try { json = text ? JSON.parse(text) : null; } catch { json = null; }
        resolve({ status: res.statusCode, headers: res.headers, text, json });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * Plays the page (local-wallet-setup-vault-page.mjs) step by step: the same browser vault module, PRF only inside
 * this "browser", extension outputs stripped before posting. Every posted body is recorded for leak checks.
 */
async function browser(f, session, { keyHex = TEST_KEY } = {}) {
  const res = await request(session, { method: 'POST', path: '/setup/session', headers: { origin: session.origin }, body: { token: session.token } });
  assert.equal(res.status, 200, res.text);
  const cookie = String([res.headers['set-cookie']].flat()[0]).match(new RegExp(`${SETUP_SESSION_COOKIE}=([^;]+)`))[1];
  const posted = [];
  const ctx = { owner: deriveOwner(keyHex), posted, mode: res.json.mode, resume: res.json.resume, rpId: res.json.rpId };
  const post = (p, body) => {
    posted.push(JSON.stringify(body));
    return request(session, {
      method: 'POST', path: p, body,
      headers: { origin: session.origin, cookie: `${SETUP_SESSION_COOKIE}=${cookie}`, [SETUP_CSRF_HEADER]: res.json.csrfToken },
    });
  };
  const ok = async (p, body) => {
    const r = await post(p, body);
    assert.equal(r.status, 200, `${p}: ${r.text}`);
    return r.json;
  };
  const strip = (response) => ({ ...response, clientExtensionResults: {} });
  const getWithPrf = async (options, prfInput) => {
    const response = await f.authenticator.authenticate({ optionsJSON: options, origin: session.origin, prfInput });
    return { prf: new Uint8Array(response.clientExtensionResults.prf.results.first), response: strip(response) };
  };
  const unlockOpts = () => ({
    trusted: { vaultId: ctx.vaultId, rpId: ctx.rpId, credentialId: ctx.credentialId }, deriveOwner, expectedOwner: ctx.owner,
  });
  const steps = {
    post,
    ok,
    async owner(username = 'admin') {
      const data = await ok('/setup/vault/owner', { ownerHex41: ctx.owner.hex41, username });
      ctx.vaultId = data.vaultId;
      return data;
    },
    async register() {
      const { options } = await ok('/setup/vault/register/options', {});
      ctx.registration = options;
      const reg = await f.authenticator.register({ optionsJSON: options, origin: session.origin });
      assert.equal(reg.clientExtensionResults.prf.enabled, true);
      ctx.credentialId = (await ok('/setup/vault/register/verify', { response: strip(reg) })).credentialId;
    },
    async encrypt({ envelopeOverride = null } = {}) {
      const { options } = await ok('/setup/vault/assert/options', { purpose: 'PRF_CREATE' });
      const prfInput = globalThis.crypto.getRandomValues(new Uint8Array(32));
      const { prf, response } = await getWithPrf(options, prfInput);
      ctx.prfOutputs = [...(ctx.prfOutputs ?? []), hexOf(prf)];
      await ok('/setup/vault/assert/verify', { purpose: 'PRF_CREATE', response });
      ctx.recoveryKey = webVault.newRecoveryKey();
      ctx.envelope = await webVault.createVault({
        privateKeyHex: keyHex, prfInput, prfOutput: prf, recoveryKey: ctx.recoveryKey,
        vaultId: ctx.vaultId, rpId: ctx.rpId, credentialId: ctx.credentialId, deriveOwner, expectedOwner: ctx.owner,
      });
      const sent = envelopeOverride ? envelopeOverride(structuredClone(ctx.envelope)) : ctx.envelope;
      return post('/setup/vault/envelope', { envelope: sent });
    },
    async proofPasskey() {
      const { message, options } = await ok('/setup/vault/proof/options', { kind: 'passkey' });
      const { prf, response } = await getWithPrf(options, webVault.envelopePrfInput(ctx.envelope));
      ctx.prfOutputs.push(hexOf(prf));
      ctx.proofMessages = [...(ctx.proofMessages ?? []), message];
      const { privateKeyHex } = await webVault.unlockWithPasskey(ctx.envelope, prf, unlockOpts());
      const signature = signSetupProofChecked(ethers, privateKeyHex, message, { kind: 'passkey', origin: session.origin, nowMs: Date.now() });
      return post('/setup/vault/proof/verify', { kind: 'passkey', signature, response });
    },
    async proofRecovery({ signWith = null } = {}) {
      const { message } = await ok('/setup/vault/proof/options', { kind: 'recovery' });
      ctx.proofMessages = [...(ctx.proofMessages ?? []), message];
      const { privateKeyHex } = await webVault.unlockWithRecovery(ctx.envelope, ctx.recoveryKey, unlockOpts());
      const signature = signWith
        ? signSetupProof(ethers, signWith, message)
        : signSetupProofChecked(ethers, privateKeyHex, message, { kind: 'recovery', origin: session.origin, nowMs: Date.now() });
      return post('/setup/vault/proof/verify', { kind: 'recovery', signature });
    },
    commit(backupConfirmed = true) {
      return post('/setup/vault/commit', { backupConfirmed });
    },
  };
  return { ctx, ...steps };
}

async function fullFlow(f, session) {
  const b = await browser(f, session);
  await b.owner();
  await b.register();
  assert.equal((await b.encrypt()).status, 200);
  assert.equal((await b.proofPasskey()).status, 200);
  assert.equal((await b.proofRecovery()).status, 200);
  const done = await b.commit();
  assert.equal(done.status, 200, done.text);
  return { b, done: done.json };
}

const inspect = (f) => inspectLocalWalletIdentity({
  envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, chain: f.chain, expectedChainId: NILE_CHAIN_ID, acl: f.acl, initTokenFile: f.initTokenFile,
});
const bootstrap = (f, store) => bootstrapLocalWalletIdentity({
  store, holder: 'server:test', pid: 99, initTokenFile: f.initTokenFile, acl: f.acl,
  envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, chain: f.chain, expectedChainId: NILE_CHAIN_ID, signerOptions: { toAddress },
});

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((d) => d.isFile())
    .map((d) => path.join(d.parentPath ?? d.path, d.name));
}

/**
 * Not committed: no VAULT config enabled, no envelope committed or staged, no temp files next to .env or in the key
 * directory, no user or credential recorded, lease released, and no secret in any file left on disk.
 */
function assertNotCommitted(f, secrets = []) {
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV, '.env untouched: no VAULT config enabled');
  assert.deepEqual(filesUnder(f.keyDir), [], 'no envelope, staging or temp file in the key directory');
  assert.deepEqual(filesUnder(path.dirname(f.envFile)), [f.envFile], 'no temp file next to .env');
  f.withStore((lw) => {
    assert.equal(lw.countUsers(), 0, 'no user recorded');
    assert.equal(lw.getFlag('INIT_CLOSED'), null);
    assert.equal(lw.getLease(), null, 'lease released');
  });
  for (const file of filesUnder(f.root)) {
    const text = fs.readFileSync(file).toString('latin1');
    for (const s of secrets) assert.equal(text.includes(s), false, `${path.basename(file)} holds a secret`);
  }
}

const secretsOf = (ctx) => [
  TEST_KEY,
  ...(ctx.recoveryKey ? [hexOf(ctx.recoveryKey)] : []),
  ...(ctx.prfOutputs ?? []),
  ...(ctx.prfOutputs ?? []).map((h) => Buffer.from(h, 'hex').toString('base64')),
];

// ---------------------------------------------------------------- end to end

test('should create the vault in order, send only ciphertext and public data, and start locked afterwards', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  assert.equal(session.mode, 'FRESH');
  const { b, done } = await fullFlow(f, session);
  assert.equal(done.status, 'CREATED');
  assert.equal(done.owner, A58);
  assert.equal(done.locked, true);
  assert.ok(f.seenOrigins.length >= 3 && f.seenOrigins.every((o) => o === session.origin), 'WebAuthn verified against the setup origin');

  // Nothing secret ever reached the server or the disk.
  const secrets = [TEST_KEY, hexOf(b.ctx.recoveryKey), ...b.ctx.prfOutputs, ...b.ctx.prfOutputs.map((h) => Buffer.from(h, 'hex').toString('base64'))];
  const vaultFile = path.join(f.keyDir, VAULT_FILE_NAME);
  const onDisk = [fs.readFileSync(f.envFile, 'utf8'), fs.readFileSync(vaultFile, 'utf8'), fs.readFileSync(f.progressFile, 'utf8')];
  for (const s of secrets) {
    for (const body of b.ctx.posted) assert.equal(body.includes(s), false, 'posted body leaks a secret');
    for (const text of onDisk) assert.equal(text.includes(s), false, 'file leaks a secret');
  }
  assert.equal(fs.existsSync(path.join(f.keyDir, VAULT_STAGING_FILE_NAME)), false, 'staging removed after commit');
  assert.equal(readProgress(f.progressFile).phase, 'DONE');

  const env = fs.readFileSync(f.envFile, 'utf8');
  assert.ok(env.startsWith(BASE_ENV), 'existing lines kept');
  assert.equal(readEnvText(env, ENV_OWNER), A58);
  assert.equal(path.resolve(readEnvText(env, ENV_VAULT_FILE)), path.resolve(vaultFile));
  assert.equal(readEnvText(env, ENV_VAULT_ID), b.ctx.vaultId);
  assert.equal(readEnvText(env, ENV_KEY_FILE), null);

  const saved = JSON.parse(fs.readFileSync(vaultFile, 'utf8'));
  assert.equal(saved.binding.credentialId, b.ctx.credentialId);
  f.withStore((lw) => {
    const [user] = lw.listUsers();
    assert.equal(user.ownerHex41, A);
    assert.equal(lw.getFlag('INIT_CLOSED'), '1');
    assert.equal(lw.getOwnerBinding(), A);
    assert.deepEqual(lw.listCredentials(user.userId).map((c) => c.credentialId), [b.ctx.credentialId]);
  });
  // The saved envelope really opens with this credential's PRF on the stored input (and only that).
  const prfOnStored = f.authenticator.prfOf(b.ctx.credentialId, nodeVault.envelopePrfInput(saved));
  const opts = { trusted: { vaultId: b.ctx.vaultId, rpId: 'localhost', credentialId: b.ctx.credentialId }, deriveOwner, expectedOwner: { hex41: A, base58: A58 } };
  assert.equal(nodeVault.unlockWithPasskey(saved, prfOnStored, opts).owner.hex41, A);

  // "Restart": the service inspects and bootstraps locked — trusted binding, no signer, no lease.
  assert.equal((await b.post('/setup/shutdown', {})).json.status, 'CREATED');
  assert.equal((await session.done).status, 'CREATED');
  const { report } = await inspect(f);
  assert.equal(report.keySource, 'VAULT');
  assert.equal(report.locked, true);
  assert.equal(report.vault.bindingTrusted, true);
  assert.equal(report.vault.unlocked, false);
  assert.equal(report.ready, false);
  const s = f.openStores(f.dbFile);
  const boot = await bootstrap(f, s.lw);
  assert.equal(boot.enabled, false);
  assert.equal(boot.locked, true);
  assert.equal(boot.disabled.code, 'VAULT_LOCKED');
  assert.equal(boot.signer, undefined);
  assert.equal(s.lw.getLease(), null);
  s.close();

  // A second run sees the finished vault and refuses to set up again.
  await assert.rejects(start(f), (e) => e.code === 'ALREADY_CONFIGURED');
});

test('should serve the page with script-src self, no inline script, and only the whitelisted browser modules', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const page = await request(session, { path: '/setup' });
  assert.equal(page.status, 200);
  assert.match(page.headers['content-security-policy'], /script-src 'self'/);
  assert.doesNotMatch(page.headers['content-security-policy'], /unsafe-inline'[^;]*;?\s*$|script-src[^;]*unsafe/);
  assert.equal((page.text.match(/<script\b[^>]*>/g) ?? []).every((tag) => /\bsrc=/.test(tag)), true, 'no inline script');
  assert.equal(/https?:\/\/(?!localhost)/.test(page.text), false, 'nothing third-party');
  for (const name of ['local-wallet-setup-vault-page.mjs', 'local-wallet-vault-browser.mjs', 'local-wallet-vault-format.mjs', 'local-wallet-prf.mjs', 'local-wallet-vault-setup-proof.mjs', 'ethers.min.js']) {
    const r = await request(session, { path: `/setup/assets/${name}` });
    assert.equal(r.status, 200, name);
    assert.match(r.headers['content-type'], /^text\/javascript/);
  }
  for (const p of ['/setup/assets/local-wallet-vault.mjs', '/setup/assets/local-wallet-store.mjs', '/setup/assets/..%2Flocal-wallet-store.mjs', '/setup/assets/../.env']) {
    assert.equal((await request(session, { path: p })).status, 404, p);
  }
  assert.equal((await request(session, { path: '/setup', headers: { host: 'evil.example' } })).status, 403);
});

// ---------------------------------------------------------------- one https origin behind a local TLS proxy

const PUBLIC_RP = 'syncnode.tail-test.ts.net';
const PUBLIC_ORIGIN = `https://${PUBLIC_RP}:10000`;

test('should create the vault bound to the public rpId when served on one https origin through a local proxy', async (t) => {
  const f = fixture(t, { rpID: PUBLIC_RP, origin: PUBLIC_ORIGIN });
  const session = await start(f, { publicOrigin: PUBLIC_ORIGIN, rpId: PUBLIC_RP });
  assert.equal(session.origin, PUBLIC_ORIGIN);
  assert.equal(session.url, `${PUBLIC_ORIGIN}/setup#token=${session.token}`);
  const { b, done } = await fullFlow(f, session);
  assert.equal(done.status, 'CREATED');
  assert.ok(f.seenOrigins.length >= 3 && f.seenOrigins.every((o) => o === PUBLIC_ORIGIN), 'WebAuthn verified against the public origin');
  assert.ok(b.ctx.proofMessages.every((m) => m.includes(`\norigin: ${PUBLIC_ORIGIN}\n`)), 'unlock proofs bound to the public origin');
  const saved = JSON.parse(fs.readFileSync(path.join(f.keyDir, VAULT_FILE_NAME), 'utf8'));
  assert.equal(saved.binding.rpId, PUBLIC_RP);
  const prfOnStored = f.authenticator.prfOf(b.ctx.credentialId, nodeVault.envelopePrfInput(saved));
  const trusted = { vaultId: b.ctx.vaultId, rpId: PUBLIC_RP, credentialId: b.ctx.credentialId };
  assert.equal(nodeVault.unlockWithPasskey(saved, prfOnStored, { trusted, deriveOwner, expectedOwner: { hex41: A, base58: A58 } }).owner.hex41, A);
  for (const s of secretsOf(b.ctx)) for (const body of b.ctx.posted) assert.equal(body.includes(s), false, 'posted body leaks a secret');
});

test('should accept only the configured public Host and Origin, and refuse loopback or foreign ones', async (t) => {
  const f = fixture(t, { rpID: PUBLIC_RP, origin: PUBLIC_ORIGIN });
  const session = await start(f, { publicOrigin: PUBLIC_ORIGIN, rpId: PUBLIC_RP });
  assert.equal((await request(session, { path: '/setup' })).status, 200);
  for (const host of [`localhost:${session.port}`, `127.0.0.1:${session.port}`, PUBLIC_RP, `evil.example:10000`]) {
    const r = await request(session, { path: '/setup', headers: { host } });
    assert.equal(r.json?.code, 'BAD_HOST', host);
  }
  for (const origin of [`http://localhost:${session.port}`, `https://${PUBLIC_RP}`, 'https://evil.example:10000']) {
    const r = await request(session, { method: 'POST', path: '/setup/session', headers: { origin }, body: { token: session.token } });
    assert.equal(r.json?.code, 'BAD_ORIGIN', origin);
  }
  const ok = await request(session, { method: 'POST', path: '/setup/session', headers: { origin: PUBLIC_ORIGIN }, body: { token: session.token } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.rpId, PUBLIC_RP);
});

test('should refuse a public origin that is not plain https or not served by the rpId, before taking the lease', async (t) => {
  assert.equal(vaultSetupPublicOrigin(`https://${PUBLIC_RP}`, PUBLIC_RP), `https://${PUBLIC_RP}`);
  assert.equal(vaultSetupPublicOrigin(`https://${PUBLIC_RP}:443/`, 'tail-test.ts.net'), `https://${PUBLIC_RP}`);
  for (const [value, rpId] of [
    [`http://${PUBLIC_RP}:10000`, PUBLIC_RP],
    [`${PUBLIC_ORIGIN}/setup`, PUBLIC_RP],
    [`${PUBLIC_ORIGIN}/?x=1`, PUBLIC_RP],
    [`https://user:pw@${PUBLIC_RP}`, PUBLIC_RP],
    [PUBLIC_ORIGIN, 'other.ts.net'],
    [`https://evil${PUBLIC_RP}`, PUBLIC_RP],
    ['not a url', PUBLIC_RP],
  ]) {
    assert.throws(() => vaultSetupPublicOrigin(value, rpId), (e) => e.code === 'PUBLIC_ORIGIN', value);
  }
  const f = fixture(t, { rpID: PUBLIC_RP, origin: PUBLIC_ORIGIN });
  await assert.rejects(start(f, { publicOrigin: PUBLIC_ORIGIN, rpId: 'localhost' }), (e) => e.code === 'PUBLIC_ORIGIN');
  await assert.rejects(start(f, { publicOrigin: PUBLIC_ORIGIN, rpId: PUBLIC_RP, port: 70000 }), (e) => e.code === 'PORT');
  assert.equal(fs.existsSync(f.dbFile), false, 'no store opened, no lease taken');
});

// ---------------------------------------------------------------- the server never accepts secrets

test('should refuse PRF results, unknown fields and envelopes that are not canonical or not bound to this setup', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const b = await browser(f, session);
  await b.owner();
  const { options } = await b.ok('/setup/vault/register/options', {});
  const reg = await f.authenticator.register({ optionsJSON: options, origin: session.origin });
  const leaky = await b.post('/setup/vault/register/verify', { response: reg });
  assert.equal(leaky.json.code, 'EXTENSION_OUTPUT_REFUSED', 'raw clientExtensionResults are refused');
  await b.register();

  const { options: aopts } = await b.ok('/setup/vault/assert/options', { purpose: 'PRF_CREATE' });
  const withPrf = await f.authenticator.authenticate({ optionsJSON: aopts, origin: session.origin, prfInput: randomBytes(32) });
  assert.equal((await b.post('/setup/vault/assert/verify', { purpose: 'PRF_CREATE', response: withPrf })).json.code, 'EXTENSION_OUTPUT_REFUSED');
  assert.equal((await b.post('/setup/vault/owner', { ownerHex41: A, username: 'admin', privateKey: TEST_KEY })).json.code, 'UNEXPECTED_FIELD');

  for (const [label, edit, code] of [
    ['extra top-level field', (e) => ({ ...e, prfOutput: 'AAAA' }), 'ENVELOPE_REJECTED'],
    ['other credential', (e) => ({ ...e, binding: { ...e.binding, credentialId: 'x'.repeat(22) } }), 'ENVELOPE_REJECTED'],
    ['extra allowed id', (e) => ({ ...e, binding: { ...e.binding, allowedCredentialIds: [...e.binding.allowedCredentialIds, 'y'.repeat(22)] } }), 'ENVELOPE_REJECTED'],
    ['other vault id', (e) => ({ ...e, vaultId: newVaultId() }), 'ENVELOPE_REJECTED'],
  ]) {
    const r = await b.encrypt({ envelopeOverride: edit });
    assert.equal(r.json.code, code, label);
  }
  const extraBodyField = await b.post('/setup/vault/envelope', { envelope: b.ctx.envelope, recoveryKey: 'AAAA' });
  assert.equal(extraBodyField.json.code, 'UNEXPECTED_FIELD');
  await session.close();
  assertNotCommitted(f, secretsOf(b.ctx));
});

test('should enforce the order: envelope after the PRF assertion, commit only after both unlock proofs and backup confirmation', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const b = await browser(f, session);
  assert.equal((await b.post('/setup/vault/register/options', {})).json.code, 'STEP_ORDER');
  await b.owner();
  await b.register();
  assert.equal((await b.post('/setup/vault/envelope', { envelope: {} })).json.code, 'STEP_ORDER', 'no envelope before the PRF assertion');
  assert.equal((await b.encrypt()).status, 200);
  assert.equal((await b.commit()).json.code, 'STEP_ORDER', 'no commit before the passkey proof');
  assert.equal((await b.proofPasskey()).status, 200);
  assert.equal((await b.commit()).json.code, 'STEP_ORDER', 'no commit before the recovery proof');
  assert.equal((await b.proofRecovery()).status, 200);
  assert.equal((await b.commit(false)).json.code, 'BACKUP_NOT_CONFIRMED');
  assert.equal((await b.commit('yes')).json.code, 'BACKUP_NOT_CONFIRMED');
  await session.close();
  assertNotCommitted(f, secretsOf(b.ctx));
});

test('should reject an unlock proof signed by another key and a replayed proof', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const b = await browser(f, session);
  await b.owner();
  await b.register();
  await b.encrypt();
  assert.equal((await b.proofPasskey()).status, 200);
  const wrong = await b.proofRecovery({ signWith: OTHER_KEY });
  assert.equal(wrong.json.code, 'PROOF_FAILED');
  const replay = await b.post('/setup/vault/proof/verify', { kind: 'recovery', signature: '0x' + '00'.repeat(65) });
  assert.equal(replay.json.code, 'CHALLENGE_MISSING', 'a proof message is single use');
  await assert.rejects(webVault.unlockWithRecovery(b.ctx.envelope, webVault.newRecoveryKey(), {
    trusted: { vaultId: b.ctx.vaultId, rpId: 'localhost', credentialId: b.ctx.credentialId }, deriveOwner, expectedOwner: b.ctx.owner,
  }), (e) => e.code === 'DECRYPT_FAILED', 'a wrong recovery key fails in the browser before any request');
  await session.close();
  assertNotCommitted(f, secretsOf(b.ctx));
});

test('should bind each proof message to the setup session, A, purpose, a fresh nonce and an expiry', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const b = await browser(f, session);
  await b.owner();
  await b.register();
  await b.encrypt();
  const before = Date.now();
  await b.proofPasskey();
  await b.proofRecovery();
  const [pk, rec] = b.ctx.proofMessages.map(parseSetupProofMessage);
  assert.ok(pk && rec, 'both messages are well-formed setup proofs');
  assert.equal(pk.purpose, SETUP_PROOF_PURPOSE);
  assert.match(pk.purpose, /not a transaction/);
  assert.deepEqual([pk.kind, rec.kind], ['passkey', 'recovery']);
  assert.equal(pk.owner, A58);
  assert.equal(pk.origin, session.origin);
  assert.equal(pk.vaultId, b.ctx.vaultId);
  assert.equal(pk.credentialId, b.ctx.credentialId);
  assert.equal(pk.setupSession, rec.setupSession, 'one setup session');
  assert.notEqual(pk.nonce, rec.nonce, 'fresh nonce per proof');
  const expiry = Date.parse(pk.expiresAt);
  assert.ok(expiry > before && expiry <= Date.now() + 5 * 60_000, 'short expiry in the message');

  // A second browser session gets a different setup session id.
  const b2 = await browser(f, session);
  await b2.owner();
  await b2.register();
  await b2.encrypt();
  await b2.proofPasskey();
  assert.notEqual(parseSetupProofMessage(b2.ctx.proofMessages[0]).setupSession, pk.setupSession);
  await session.close();
});

test('should refuse to sign anything but an unexpired setup proof for the decrypted key\'s own A', () => {
  const origin = 'http://localhost:51234';
  const now = Date.parse('2026-10-29T00:00:00.000Z');
  const fields = {
    kind: 'recovery', setupSession: 'S'.repeat(22), origin, ownerBase58: A58, vaultId: 'vault-0123456789abcdef',
    credentialId: 'C'.repeat(22), envelopeSha256: 'ab'.repeat(32), nonce: 'N'.repeat(32), expiresAtMs: now + 60_000,
  };
  const message = buildSetupProofMessage(fields);
  const opts = { kind: 'recovery', origin, nowMs: now };
  const sig = signSetupProofChecked(ethers, TEST_KEY, message, opts);
  assert.equal(recoverSetupProofSigner(ethers, message, sig), A);

  const rejected = (m, o = opts, key = TEST_KEY) => assert.throws(
    () => signSetupProofChecked(ethers, key, m, o), (e) => e.code === 'PROOF_MESSAGE_REJECTED',
  );
  rejected('0x' + 'ab'.repeat(32), opts);
  rejected(message.replace('not a transaction', 'a transaction'));
  rejected(`${message}\namount: 1000000`);
  rejected(message, { ...opts, kind: 'passkey' });
  rejected(message, { ...opts, origin: 'http://localhost:9999' });
  rejected(message, { ...opts, nowMs: now + 60_000 });
  rejected(message, opts, OTHER_KEY);
  rejected(buildSetupProofMessage({ ...fields, ownerBase58: base58FromHex41(B) }));
  assert.equal(parseSetupProofMessage(message.replace(/\n/g, '\r\n')), null);
  assert.throws(() => buildSetupProofMessage({ ...fields, nonce: 'short' }));
});

test('should expire an unused proof challenge', async (t) => {
  const f = fixture(t);
  let clock = Date.now();
  const session = await start(f, { nowMs: () => clock, ttlMs: 60 * 60_000 });
  const b = await browser(f, session);
  await b.owner();
  await b.register();
  await b.encrypt();
  const { message } = await b.ok('/setup/vault/proof/options', { kind: 'recovery' });
  const { privateKeyHex } = await webVault.unlockWithRecovery(b.ctx.envelope, b.ctx.recoveryKey, {
    trusted: { vaultId: b.ctx.vaultId, rpId: 'localhost', credentialId: b.ctx.credentialId }, deriveOwner, expectedOwner: b.ctx.owner,
  });
  const signature = signSetupProof(ethers, privateKeyHex, message);
  clock += 5 * 60_000 + 1;
  assert.equal((await b.post('/setup/vault/proof/verify', { kind: 'recovery', signature })).json.code, 'CHALLENGE_EXPIRED');
  await session.close();
  assertNotCommitted(f, secretsOf(b.ctx));
});

test('should commit nothing and leave no secret on disk when cancelled after the envelope was built, and allow a fresh start', async (t) => {
  const f = fixture(t);
  const session = await start(f);
  const b = await browser(f, session);
  await b.owner();
  await b.register();
  await b.encrypt();
  await b.proofPasskey();
  const r = await b.post('/setup/cancel', {});
  assert.equal(r.json.status, 'CANCELLED');
  assert.equal((await session.done).status, 'CANCELLED');
  assertNotCommitted(f, secretsOf(b.ctx));
  assert.equal(assessVaultSetupGate({ envText: BASE_ENV, keyDir: f.keyDir, dbFile: f.dbFile, progressFile: f.progressFile }).mode, 'FRESH');
});

test('should refuse an A that differs from .env, an inactive A, and an address that is not lowercase hex41', async (t) => {
  const f = fixture(t, { env: `${BASE_ENV}${ENV_OWNER}=${base58FromHex41(B)}\r\n` });
  const session = await start(f);
  const b = await browser(f, session);
  assert.equal((await b.post('/setup/vault/owner', { ownerHex41: A, username: 'admin' })).json.code, 'OWNER_CONFIG_MISMATCH');
  assert.equal((await b.post('/setup/vault/owner', { ownerHex41: A.toUpperCase(), username: 'admin' })).json.code, 'ADDRESS_FORMAT');
  assert.equal((await b.post('/setup/vault/owner', { ownerHex41: B, username: 'a' })).json.code, 'USERNAME_FORMAT');
  assert.equal((await b.post('/setup/vault/owner', { ownerHex41: B, username: 'admin' })).json.code, 'ACCOUNT_MISSING');
});

// ---------------------------------------------------------------- recoverable commit

function stagingFor(f, credentialId = 'c'.repeat(22)) {
  const owner = { hex41: A, base58: A58 };
  const vaultId = newVaultId();
  const envelope = nodeVault.createVault({
    privateKeyHex: TEST_KEY, prfInput: randomBytes(32), prfOutput: randomBytes(32), recoveryKey: randomBytes(32),
    vaultId, rpId: 'localhost', credentialId, deriveOwner, expectedOwner: owner,
  });
  return buildVaultStaging({
    ownerHex41: A, username: 'admin', vaultId, keyDir: f.keyDir, envelope,
    credential: { credentialId, publicKey: randomBytes(65), counter: 0, transports: ['internal'] },
  });
}

for (const [failAt, phaseLeft] of [[2, 'STAGED'], [3, 'USER_RECORDED'], [4, 'VAULT_WRITTEN']]) {
  test(`should stay "setup unfinished" and resume when the commit is interrupted before write #${failAt}`, async (t) => {
    const f = fixture(t);
    const staging = stagingFor(f);
    let calls = 0;
    f.withStore((lw) => {
      assert.throws(() => commitVaultSetup({
        staging, envFile: f.envFile, keyDir: f.keyDir, repoRoot: f.repoRoot, acl: f.acl, progressFile: f.progressFile, lw,
        assertReady: () => { calls += 1; if (calls === failAt) throw Object.assign(Error('lease lost'), { code: 'LEASE_LOST' }); },
      }), (e) => e.code === 'LEASE_LOST');
    });
    assert.equal(readProgress(f.progressFile)?.phase ?? null, phaseLeft);
    assert.equal(readEnvText(fs.readFileSync(f.envFile, 'utf8'), ENV_VAULT_FILE), null, 'no VAULT config before the commit finishes');
    const { report } = await inspect(f);
    assert.equal(report.keySource, null, 'the service sees no key source, so nothing is enabled');

    const gate = assessVaultSetupGate({ envText: fs.readFileSync(f.envFile, 'utf8'), keyDir: f.keyDir, dbFile: f.dbFile, progressFile: f.progressFile });
    assert.equal(gate.mode, 'RESUME');
    const session = await start(f);
    assert.equal(session.mode, 'RESUME');
    const b = await browser(f, session);
    assert.equal(b.ctx.resume.ownerBase58, A58);
    assert.equal((await b.post('/setup/vault/owner', { ownerHex41: A, username: 'admin' })).json.code, 'RESUME_MODE');
    const resumed = await b.post('/setup/vault/resume', {});
    assert.equal(resumed.status, 200, resumed.text);
    assert.equal(resumed.json.status, 'RESUMED');
    await b.post('/setup/shutdown', {});
    const after = (await inspect(f)).report;
    assert.equal(after.locked, true);
    assert.equal(after.vault.bindingTrusted, true);
    assert.equal(fs.existsSync(vaultPathsFor(f.keyDir).stagingFile), false);
    f.withStore((lw) => assert.equal(lw.countUsers(), 1, 'the resumed commit did not add a second user'));
  });
}

test('should refuse to start over existing raw-key setups, existing users, a stray vault file or a corrupted staging record', async (t) => {
  const f = fixture(t);
  const gate = (env = BASE_ENV) => assessVaultSetupGate({ envText: env, keyDir: f.keyDir, dbFile: f.dbFile, progressFile: f.progressFile });
  assert.equal(gate(`${BASE_ENV}${ENV_OWNER}=${A58}\r\n${ENV_KEY_FILE}="C:/k/key"\r\n`).code, 'KEY_SOURCE_PRESENT');
  assert.equal(gate(`${BASE_ENV}${ENV_VAULT_ID}=x\r\n`).code, 'ENV_CONFLICT');

  fs.mkdirSync(f.keyDir, { recursive: true });
  fs.writeFileSync(path.join(f.keyDir, KEY_FILE_NAME), 'synthetic');
  assert.equal(gate().code, 'FILE_SETUP_PENDING');
  fs.rmSync(path.join(f.keyDir, KEY_FILE_NAME));

  fs.writeFileSync(vaultPathsFor(f.keyDir).vaultFile, '{}');
  assert.equal(gate().code, 'VAULT_FILE_EXISTS');
  assert.equal(assessSetupImportGate({ envText: BASE_ENV, envFile: f.envFile, progressFile: f.progressFile, keyDir: f.keyDir }).code, 'VAULT_SETUP_PENDING',
    'the raw-key setup-web refuses while a vault is pending');
  fs.rmSync(vaultPathsFor(f.keyDir).vaultFile);

  fs.writeFileSync(vaultPathsFor(f.keyDir).stagingFile, JSON.stringify({ ...stagingFor(f), credential: { credentialId: 'bad' } }));
  assert.equal(gate().code, 'STAGING_INVALID');
  const tampered = stagingFor(f);
  tampered.envelope = { ...tampered.envelope, recoveryKey: 'AAAA' };
  fs.writeFileSync(vaultPathsFor(f.keyDir).stagingFile, JSON.stringify(tampered));
  assert.equal(gate().code, 'STAGING_INVALID', 'a staging record carrying anything besides ciphertext is refused');
  fs.rmSync(vaultPathsFor(f.keyDir).stagingFile);

  f.withStore((lw) => lw.setFlag('INIT_CLOSED', '1'));
  assert.equal(gate().code, 'USERS_EXIST');
  await assert.rejects(start(f), (e) => e.code === 'USERS_EXIST');
});

test('should record the vault admin once, idempotently, and never next to an existing user', (t) => {
  const f = fixture(t);
  const credential = { credentialId: 'k'.repeat(22), publicKey: randomBytes(65), counter: 0 };
  f.withStore((lw) => {
    lw.putSecret('INIT_TOKEN', { valueHash: 'h' });
    const first = lw.createVaultAdminUser({ username: 'admin', displayName: 'admin', ownerHex41: A, credential });
    assert.equal(first.ok, true);
    assert.equal(first.resumed, false);
    assert.ok(lw.getSecret('INIT_TOKEN').consumedAt, 'the old init token is retired');
    assert.equal(lw.createVaultAdminUser({ username: 'admin', displayName: 'admin', ownerHex41: A, credential }).resumed, true);
    assert.equal(lw.createVaultAdminUser({ username: 'admin', displayName: 'admin', ownerHex41: B, credential }).ok, false);
    assert.equal(lw.createVaultAdminUser({ username: 'admin', displayName: 'admin', ownerHex41: A, credential: { ...credential, publicKey: randomBytes(65) } }).ok, false);
    assert.equal(lw.createVaultAdminUser({ username: 'other', displayName: 'other', ownerHex41: A, credential: { ...credential, credentialId: 'z'.repeat(22) } }).reason, 'a user already exists');
    assert.equal(lw.countUsers(), 1);
  });
});
