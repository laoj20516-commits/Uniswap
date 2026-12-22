import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { openSponsorStore } from '../scripts/resource-sponsor-store.mjs';
import { openLocalWalletStore } from '../scripts/local-wallet-store.mjs';
import { createLocalWalletAuth } from '../scripts/local-wallet-auth.mjs';
import { KEY_FILE_NAME, base58FromHex41, deriveOwnerHex41, staleKeyTemps } from '../scripts/local-wallet-keyfile.mjs';
import { ENV_KEY, ENV_KEY_FILE, ENV_OWNER, ENV_VAULT_FILE, ENV_VAULT_ID, readEnvText } from '../scripts/local-wallet-config.mjs';
import { createVault } from '../scripts/local-wallet-vault.mjs';
import { bootstrapLocalWalletIdentity, formatCheckLines, inspectLocalWalletIdentity, runSetup } from '../scripts/local-wallet-setup.mjs';
import { commitTronlinkImport } from '../scripts/local-wallet-tronlink-import.mjs';
import { parseKeyringValue } from '../scripts/local-wallet-tronlink-source.mjs';
import { A, B, KEY_A, NILE_CHAIN_ID, R, accountOf, toAddress } from './helpers/native-harness.mjs';
import { fakeAcl } from './helpers/fake-acl.mjs';
import { createSoftAuthenticator, softWebAuthnHooks } from './helpers/soft-webauthn.mjs';

/** Dedicated test key (harness key A = 0x11…11) in temp directories only. */
const TEST_KEY = KEY_A.privateKey.slice(2);
const A58 = base58FromHex41(A);
const ORIGIN = 'http://localhost:8792';
const BASE_ENV = '# existing secrets stay byte for byte\r\nTRONGRID_API_KEY=keep-me\r\n';

function fixture(t, { env = BASE_ENV, account = accountOf(A), chainId = NILE_CHAIN_ID, chainError = null } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lw-setup-'));
  const opened = [];
  t.after(() => {
    for (const close of opened) {
      try { close(); } catch { /* already closed */ }
    }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const f = {
    root,
    envFile: path.join(root, 'tron-policy', '.env'),
    repoRoot: path.join(root, 'repo'),
    keyDir: path.join(root, 'private', 'local-wallet'),
    dbFile: path.join(root, 'cache', 'sponsor.sqlite'),
    progressFile: path.join(root, 'cache', 'local-wallet-setup.json'),
    initTokenFile: path.join(root, 'cache', 'local-wallet-init-token.txt'),
    accounts: { [A]: account },
    acl: fakeAcl(),
    out: [],
  };
  fs.mkdirSync(path.dirname(f.envFile), { recursive: true });
  fs.mkdirSync(f.repoRoot, { recursive: true });
  if (env !== null) fs.writeFileSync(f.envFile, env);
  f.chain = {
    assertChain: async () => {
      if (chainError) throw Error(chainError);
      return chainId;
    },
    getAccount: async (hex41) => structuredClone(f.accounts[hex41] ?? {}),
  };
  f.openStores = (file) => {
    const sponsor = openSponsorStore({ file });
    const lw = openLocalWalletStore({ db: sponsor.db, tx: (w) => sponsor.tx(w) });
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      sponsor.close();
    };
    opened.push(close);
    return { lw, sponsor, close };
  };
  f.withStore = (fn) => {
    const s = f.openStores(f.dbFile);
    try { return fn(s.lw); } finally { s.close(); }
  };
  return f;
}

/** Scripted terminal: answers in order; records which kind of question was asked (never the answer). */
function script(answers) {
  const asked = [];
  const queue = [...answers];
  const next = (kind) => async (question) => {
    asked.push({ kind, question });
    if (!queue.length) throw Error(`unexpected ${kind} prompt: ${question}`);
    const a = queue.shift();
    return typeof a === 'function' ? a() : a;
  };
  return { asked, prompt: { text: next('text'), secret: next('secret') } };
}

const setup = (f, answers, extra = {}) => {
  const s = script(answers);
  return { s, run: runSetup({
    envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, progressFile: f.progressFile, keyDir: f.keyDir,
    chain: f.chain, expectedChainId: NILE_CHAIN_ID, acl: f.acl, prompt: s.prompt, openStores: f.openStores,
    out: (line) => f.out.push(line), holder: 'setup:test', pid: 4242, ...extra,
  }) };
};

const inspect = (f, extra = {}) => inspectLocalWalletIdentity({
  envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, chain: f.chain, expectedChainId: NILE_CHAIN_ID,
  acl: f.acl, initTokenFile: f.initTokenFile, ...extra,
});

const keyVariants = [TEST_KEY, TEST_KEY.toUpperCase(), `0x${TEST_KEY}`];
const assertNoKey = (label, text) => {
  for (const v of keyVariants) assert.equal(String(text).includes(v), false, `${label} must not contain the key`);
};
const readOr = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '');
const envTemps = (f) => fs.readdirSync(path.dirname(f.envFile)).filter((n) => n.includes('.lw-tmp-'));

/** Every file under root with its sha256 and mtime: proves a step wrote nothing. */
function tree(root) {
  const out = {};
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else out[path.relative(root, p)] = `${createHash('sha256').update(fs.readFileSync(p)).digest('hex')}:${fs.statSync(p).mtimeMs}`;
    }
  };
  walk(root);
  return out;
}

async function importFresh(f) {
  const { run } = setup(f, [TEST_KEY, ` 0x${TEST_KEY.toUpperCase()} `, 'yes']);
  return run;
}

// ---------------------------------------------------------------- setup: first import

test('should import A once: restricted key file, minimal .env update, progress DONE and nothing secret outside the key file', async (t) => {
  const f = fixture(t);
  const { s, run } = setup(f, [TEST_KEY, ` 0x${TEST_KEY.toUpperCase()} `, 'Y']);
  const result = await run;
  assert.equal(result.status, 'IMPORTED');
  assert.equal(result.owner, A58);
  assert.deepEqual(s.asked.map((q) => q.kind), ['secret', 'secret', 'text'], 'the address is never typed, only confirmed');
  assert.ok(f.out.includes(`该私钥对应的钱包 A：${A58}`), 'the derived A is shown in full before confirming');

  const keyFile = path.join(f.keyDir, KEY_FILE_NAME);
  assert.equal(fs.readFileSync(keyFile, 'utf8').trim(), TEST_KEY);
  assert.deepEqual(f.acl.inspect(keyFile).problems, []);
  assert.deepEqual(f.acl.inspect(f.keyDir).problems, []);
  assert.deepEqual(staleKeyTemps(f.keyDir), []);

  const env = fs.readFileSync(f.envFile, 'utf8');
  assert.ok(env.startsWith(BASE_ENV), 'existing lines are kept byte for byte');
  assert.equal(readEnvText(env, ENV_OWNER), A58);
  assert.equal(path.resolve(readEnvText(env, ENV_KEY_FILE)), path.resolve(keyFile));
  assert.equal(readEnvText(env, ENV_KEY), null);
  assert.ok(env.endsWith('\r\n'), 'keeps the CRLF style');
  assert.deepEqual(envTemps(f), []);
  assert.equal(JSON.parse(fs.readFileSync(f.progressFile, 'utf8')).phase, 'DONE');

  assertNoKey('setup output', f.out.join('\n'));
  assertNoKey('.env', env);
  assertNoKey('progress record', fs.readFileSync(f.progressFile, 'utf8'));
  assert.equal(f.withStore((lw) => lw.getLease()), null, 'setup releases the identity lease');
});

test('should not change anything when setup runs again on a complete configuration', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const before = tree(f.root);
  const { s, run } = setup(f, []);
  assert.equal((await run).status, 'ALREADY_CONFIGURED');
  assert.equal(s.asked.length, 0);
  const after = tree(f.root);
  for (const name of Object.keys(before).filter((n) => !n.startsWith('cache'))) assert.equal(after[name], before[name], name);
});

test('should refuse mismatching key entries without asking to confirm, writing or echoing the input', async (t) => {
  const f = fixture(t);
  const otherKey = 'ab'.repeat(32);
  const { s, run } = setup(f, [TEST_KEY, otherKey]);
  await assert.rejects(run, (e) => {
    assert.equal(e.code, 'CONFIRM_MISMATCH');
    assertNoKey('error', `${e.message}\n${e.stack}`);
    assert.equal(`${e.message}${e.stack}`.includes(otherKey), false);
    return true;
  });
  assert.deepEqual(s.asked.map((q) => q.kind), ['secret', 'secret']);
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
  assert.equal(fs.existsSync(f.progressFile), false);
});

// Before confirmation setup has already opened the database, taken (and on exit released) the lease and removed
// stale temps; the promise is narrower: no node query, no key file, no .env change, no progress record.
for (const answer of ['no', '', 'yess']) {
  test(`should not query the node, create the key file or change .env when the derived A is not confirmed (answer ${JSON.stringify(answer)})`, async (t) => {
    const f = fixture(t, { chainError: 'fetch failed ECONNREFUSED' });
    await assert.rejects(setup(f, [TEST_KEY, TEST_KEY, answer]).run, (e) => {
      assert.equal(e.code, 'NOT_CONFIRMED');
      assertNoKey('error', `${e.message}\n${e.stack}`);
      return true;
    });
    assertNoKey('setup output', f.out.join('\n'));
    assert.equal(fs.existsSync(f.keyDir), false);
    assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
    assert.equal(fs.existsSync(f.progressFile), false);
    assert.equal(f.withStore((lw) => lw.getLease()), null);
  });
}

for (const [name, opts, code] of [
  ['a node that is not Nile', { chainError: 'Node chain id 1 is not the expected 3448148188' }, 'NODE_NOT_NILE'],
  ['an unreachable node', { chainError: 'fetch failed ECONNREFUSED' }, 'NODE_UNREACHABLE'],
  ['an A that does not exist on Nile', { account: {} }, 'ACCOUNT_MISSING'],
  ['an A whose owner is 2-of-2', { account: accountOf(A, { owner: { permission_name: 'owner', threshold: 2, keys: [{ address: A, weight: 1 }, { address: R, weight: 1 }] } }) }, 'OWNER_NOT_PLAIN'],
]) {
  test(`should write nothing for ${name}`, async (t) => {
    const f = fixture(t, opts);
    await assert.rejects(importFresh(f), { code });
    assert.equal(fs.existsSync(f.keyDir), false);
    assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
    assert.equal(fs.existsSync(f.progressFile), false);
  });
}

test('should refuse an existing KEY + KEY_FILE conflict without choosing one', async (t) => {
  const env = `${BASE_ENV}${ENV_OWNER}=${A58}\r\n${ENV_KEY}=${TEST_KEY}\r\n${ENV_KEY_FILE}="C:/nowhere/key"\r\n`;
  const f = fixture(t, { env });
  await assert.rejects(setup(f, []).run, (e) => e.code === 'ENV_CONFLICT' && !e.message.includes(TEST_KEY));
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), env);
});

test('should refuse an A different from the one registered users are bound to', async (t) => {
  const f = fixture(t);
  f.withStore((lw) => lw.setFlag('OWNER_BINDING_HEX41', B));
  await assert.rejects(importFresh(f), { code: 'OWNER_BOUND_ELSEWHERE' });
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
});

/** A stopped server's leftover: a signed USDT transfer from A whose broadcast result is unknown. */
function seedPendingTransfer(f) {
  const s = f.openStores(f.dbFile);
  try {
    const { task } = s.sponsor.createTask({
      requestId: 'req-pending', chainId: NILE_CHAIN_ID, providerHex41: R, ownerHex41: A, ownerBase58: A58,
      accountHex41: A, tokenHex41: R, mode: 'SERVER_OWNER_USDT_TRANSFER', sponsored: false,
    });
    return s.sponsor.insertOperation({
      sponsorId: task.sponsorId, kind: 'SERVER_TRANSFER', expected: {}, signedTx: { txID: 'ab' }, txID: 'ab'.repeat(32),
      broadcastState: 'UNKNOWN',
    }).operationId;
  } finally {
    s.close();
  }
}

test('should refuse to import while a stopped server left an unsettled signed transfer, even with the lease free', async (t) => {
  const f = fixture(t);
  const operationId = seedPendingTransfer(f);
  assert.equal(f.withStore((lw) => lw.getLease()), null, 'no server holds the lease');
  const { s, run } = setup(f, [TEST_KEY, TEST_KEY, 'yes']);
  await assert.rejects(run, (e) => {
    assert.equal(e.code, 'PENDING_TASKS');
    assert.ok(e.message.includes(operationId));
    return true;
  });
  assert.equal(s.asked.length, 0, 'refused before the key is asked');
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
  assert.equal(fs.existsSync(f.progressFile), false);
  assert.equal(f.withStore((lw) => lw.getLease()), null, 'the setup lease is released');
});

test('should refuse owner repair and resume while a transfer is unsettled, but still report a complete configuration', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const complete = fs.readFileSync(f.envFile, 'utf8');
  seedPendingTransfer(f);
  assert.equal((await setup(f, []).run).status, 'ALREADY_CONFIGURED');

  const withoutOwner = complete.split('\r\n').filter((l) => !l.startsWith(`${ENV_OWNER}=`)).join('\r\n');
  fs.writeFileSync(f.envFile, withoutOwner);
  const repair = setup(f, ['yes']);
  await assert.rejects(repair.run, { code: 'PENDING_TASKS' });
  assert.equal(repair.s.asked.length, 0);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), withoutOwner);

  fs.writeFileSync(f.envFile, BASE_ENV);
  const resume = setup(f, ['yes']);
  await assert.rejects(resume.run, { code: 'PENDING_TASKS' });
  assert.equal(resume.s.asked.length, 0);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
});

test('should refuse to run while the server (or another setup) holds the identity lease', async (t) => {
  const f = fixture(t);
  f.withStore((lw) => assert.equal(lw.acquireLease({ holder: 'server:other', purpose: 'SERVER', pid: 7, ttlMs: 60_000 }).ok, true));
  const { s, run } = setup(f, [TEST_KEY, TEST_KEY, 'yes']);
  await assert.rejects(run, { code: 'LEASE_HELD' });
  assert.equal(s.asked.length, 0);
  assert.equal(fs.existsSync(f.keyDir), false);
  assert.equal(f.withStore((lw) => lw.getLease().holder), 'server:other');
});

test('should allow only one of two concurrent setups to import', async (t) => {
  const f = fixture(t);
  const first = setup(f, [TEST_KEY, TEST_KEY, 'yes'], { holder: 'setup:one' });
  const second = setup(f, [TEST_KEY, TEST_KEY, 'yes'], { holder: 'setup:two' });
  const results = await Promise.allSettled([first.run, second.run]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'LEASE_HELD');
  assert.equal(fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME), 'utf8').trim(), TEST_KEY);
});

// ---------------------------------------------------------------- setup: resume

test('should report "key saved, config incomplete" when .env changes during setup, then resume without asking for the key', async (t) => {
  const f = fixture(t);
  const { run } = setup(f, [TEST_KEY, TEST_KEY, () => {
    fs.appendFileSync(f.envFile, 'EDITED_BY_USER=1\r\n');
    return 'yes';
  }]);
  await assert.rejects(run, (e) => {
    assert.equal(e.code, 'ENV_WRITE_FAILED_KEY_SAVED');
    assert.match(e.message, /密钥已保存、配置未完成/);
    assertNoKey('error', e.message);
    return true;
  });
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), `${BASE_ENV}EDITED_BY_USER=1\r\n`);
  assert.deepEqual(envTemps(f), []);
  assert.equal(JSON.parse(fs.readFileSync(f.progressFile, 'utf8')).phase, 'KEY_WRITTEN');
  const keyBytes = fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME));

  const resume = setup(f, ['yes']);
  assert.equal((await resume.run).status, 'RESUMED');
  assert.deepEqual(resume.s.asked.map((q) => q.kind), ['text'], 'the key is not asked again, only the derived A confirmed');
  assert.ok(f.out.includes(`该私钥对应的钱包 A：${A58}`));
  assert.deepEqual(fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME)), keyBytes);
  const env = fs.readFileSync(f.envFile, 'utf8');
  assert.ok(env.startsWith(`${BASE_ENV}EDITED_BY_USER=1\r\n`));
  assert.equal(readEnvText(env, ENV_OWNER), A58);
  assertNoKey('.env', env);
});

test('should keep an edit made while the .env replace is locked, and keep the saved key for resume', async (t) => {
  const f = fixture(t);
  const realRename = fs.renameSync;
  const rename = t.mock.method(fs, 'renameSync', (from, to) => {
    if (path.resolve(to) !== path.resolve(f.envFile)) return realRename(from, to);
    fs.appendFileSync(f.envFile, 'EDITED_WHILE_LOCKED=1\r\n');
    throw Object.assign(Error('resource busy'), { code: 'EBUSY' });
  });
  await assert.rejects(importFresh(f), (e) => {
    assert.equal(e.code, 'ENV_WRITE_FAILED_KEY_SAVED');
    assertNoKey('error', e.message);
    return true;
  });
  rename.mock.restore();
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), `${BASE_ENV}EDITED_WHILE_LOCKED=1\r\n`, 'the external edit is not overwritten');
  assert.deepEqual(envTemps(f), []);
  assert.equal(fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME), 'utf8').trim(), TEST_KEY);
  assert.equal((await setup(f, ['yes']).run).status, 'RESUMED');
  assert.ok(fs.readFileSync(f.envFile, 'utf8').startsWith(`${BASE_ENV}EDITED_WHILE_LOCKED=1\r\n`));
});

test('should clean the restricted .env temp when writing .env fails after the key was saved', async (t) => {
  const f = fixture(t);
  let failEnv = true;
  f.acl = fakeAcl({ failOn: (target) => failEnv && path.basename(target).includes('.lw-tmp-') });
  await assert.rejects(importFresh(f), { code: 'ENV_WRITE_FAILED_KEY_SAVED' });
  assert.deepEqual(envTemps(f), []);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), BASE_ENV);
  failEnv = false;
  assert.equal((await setup(f, ['yes']).run).status, 'RESUMED');
});

test('should keep the saved key file and .env untouched when the resumed A is declined or bound elsewhere', async (t) => {
  const f = fixture(t);
  let failEnv = true;
  f.acl = fakeAcl({ failOn: (target) => failEnv && path.basename(target).includes('.lw-tmp-') });
  await assert.rejects(importFresh(f), { code: 'ENV_WRITE_FAILED_KEY_SAVED' });
  failEnv = false;
  const keyBytes = fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME));
  const env = fs.readFileSync(f.envFile, 'utf8');

  await assert.rejects(setup(f, ['no']).run, { code: 'NOT_CONFIRMED' });
  f.withStore((lw) => lw.setFlag('OWNER_BINDING_HEX41', B));
  const bound = setup(f, ['yes']);
  await assert.rejects(bound.run, { code: 'OWNER_BOUND_ELSEWHERE' });
  assert.equal(bound.s.asked.length, 0, 'a mismatching binding is refused before asking anything');

  assert.deepEqual(fs.readFileSync(path.join(f.keyDir, KEY_FILE_NAME)), keyBytes);
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), env);
});

test('should add only the missing owner when a key source is already configured', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const env = fs.readFileSync(f.envFile, 'utf8');
  fs.writeFileSync(f.envFile, env.split('\r\n').filter((l) => !l.startsWith(`${ENV_OWNER}=`)).join('\r\n'));
  const { s, run } = setup(f, ['yes']);
  assert.equal((await run).status, 'REPAIRED_OWNER');
  assert.deepEqual(s.asked.map((q) => q.kind), ['text']);
  assert.equal(readEnvText(fs.readFileSync(f.envFile, 'utf8'), ENV_OWNER), A58);
});

// ---------------------------------------------------------------- check (read-only)

test('should check without writing anything, even when the database does not exist', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  fs.rmSync(path.dirname(f.dbFile), { recursive: true, force: true });
  const before = tree(f.root);
  const { report } = await inspect(f);
  assert.deepEqual(tree(f.root), before);
  assert.equal(fs.existsSync(f.dbFile), false);
  assert.equal(report.ok, true, [...report.configProblems, ...report.liveProblems].join('; '));
  assert.equal(report.ready, false, 'no admin user yet');
  const lines = formatCheckLines(report).join('\n');
  assert.match(lines, /网络：Nile/);
  assert.ok(lines.includes(`钱包：${A58.slice(0, 7)}…${A58.slice(-4)}`));
  assert.match(lines, /广播：未执行/);
  assert.equal(lines.includes(A58), false, 'the wallet address is masked');
  assertNoKey('check output', lines);
  assertNoKey('check report', JSON.stringify(report));
});

test('should report nothing configured without problems when .env has no local-wallet entries', async (t) => {
  const f = fixture(t);
  const { report } = await inspect(f);
  assert.equal(report.configured, false);
  assert.equal(report.ok, false);
  assert.deepEqual(report.configProblems, []);
});

test('should flag a key file whose ACL is not restricted, and a configured A that differs from the key', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const loose = fixture(t);
  loose.withStore(() => {});
  fs.writeFileSync(loose.envFile, fs.readFileSync(f.envFile));
  const { report } = await inspect(loose);
  assert.equal(report.filePermissions.status, 'FAIL');
  assert.equal(report.ok, false);

  const env = fs.readFileSync(f.envFile, 'utf8').replace(`${ENV_OWNER}=${A58}`, `${ENV_OWNER}=${base58FromHex41(B)}`);
  fs.writeFileSync(f.envFile, env);
  const mismatch = (await inspect(f)).report;
  assert.equal(mismatch.address.status, 'FAIL');
  assert.equal(mismatch.ok, false);
});

// ---------------------------------------------------------------- server bootstrap + init token

const bootstrap = (f, store, holder = 'server:test') => bootstrapLocalWalletIdentity({
  store, holder, pid: 99, initTokenFile: f.initTokenFile, acl: f.acl,
  envFile: f.envFile, repoRoot: f.repoRoot, dbFile: f.dbFile, chain: f.chain, expectedChainId: NILE_CHAIN_ID,
  signerOptions: { toAddress },
});

test('should enable local-wallet, take the lease and reuse the same init token across restarts', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const s = f.openStores(f.dbFile);
  const first = await bootstrap(f, s.lw);
  assert.equal(first.enabled, true);
  assert.equal(first.init.state, 'ROTATED');
  assert.equal(s.lw.leaseHeldBy('server:test'), true);
  const token = fs.readFileSync(f.initTokenFile, 'utf8').trim();
  assert.deepEqual(f.acl.inspect(f.initTokenFile).problems, []);

  s.lw.releaseLease('server:test');
  const second = await bootstrap(f, s.lw, 'server:restart');
  assert.equal(second.init.state, 'REUSED');
  assert.equal(fs.readFileSync(f.initTokenFile, 'utf8').trim(), token);
});

test('should disable only local-wallet when the configuration is broken or the lease is held', async (t) => {
  const f = fixture(t);
  const s = f.openStores(f.dbFile);
  assert.equal((await bootstrap(f, s.lw)).configured, false);

  fs.appendFileSync(f.envFile, `${ENV_OWNER}=${A58}\r\n${ENV_KEY_FILE}="${path.join(f.root, 'missing.key').replace(/\\/g, '/')}"\r\n`);
  const broken = await bootstrap(f, s.lw);
  assert.equal(broken.enabled, false);
  assert.equal(broken.disabled.code, 'CONFIG_INVALID');
  assert.equal(s.lw.getLease(), null, 'a broken configuration never takes the lease');
  assert.equal(fs.existsSync(f.initTokenFile), false);

  const ok = fixture(t);
  await importFresh(ok);
  const s2 = ok.openStores(ok.dbFile);
  s2.lw.acquireLease({ holder: 'setup:x', purpose: 'SETUP', pid: 5, ttlMs: 60_000 });
  const held = await bootstrap(ok, s2.lw);
  assert.equal(held.enabled, false);
  assert.equal(held.disabled.code, 'LEASE_HELD');
});

test('should retire the old init token and its pending registration when the token is rotated', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const s = f.openStores(f.dbFile);
  await bootstrap(f, s.lw);
  const oldToken = fs.readFileSync(f.initTokenFile, 'utf8').trim();
  const soft = createSoftAuthenticator();
  const auth = createLocalWalletAuth({
    store: s.lw, owner: toAddress(A, 'A'), origin: ORIGIN, rpID: 'localhost',
    webauthn: softWebAuthnHooks(soft, { origin: ORIGIN, rpID: 'localhost' }),
  });
  const { options } = await auth.registerOptions({ initToken: oldToken, username: 'admin', displayName: 'Admin' });
  const response = await soft.register({ optionsJSON: options, origin: ORIGIN });

  fs.rmSync(f.initTokenFile);
  s.lw.releaseLease('server:test');
  assert.equal((await bootstrap(f, s.lw, 'server:2')).init.state, 'ROTATED');
  const newToken = fs.readFileSync(f.initTokenFile, 'utf8').trim();
  assert.notEqual(newToken, oldToken);

  await assert.rejects(auth.registerVerify({ response }));
  await assert.rejects(auth.registerOptions({ initToken: oldToken, username: 'admin', displayName: 'Admin' }));
  assert.equal(s.lw.countUsers(), 0);

  const fresh = await auth.registerOptions({ initToken: newToken, username: 'admin', displayName: 'Admin' });
  const ok = await auth.registerVerify({ response: await soft.register({ optionsJSON: fresh.options, origin: ORIGIN }) });
  assert.ok(ok.session?.token);
  assert.equal(s.lw.getOwnerBinding(), A);

  s.lw.releaseLease('server:2');
  assert.equal((await bootstrap(f, s.lw, 'server:3')).init.state, 'CLOSED');
  assert.equal(fs.existsSync(f.initTokenFile), false);
});

test('should refuse to rotate the init token once a user exists', (t) => {
  const f = fixture(t);
  f.withStore((lw) => {
    assert.equal(lw.rotateInitToken({ valueHash: 'h1' }).ok, true);
    lw.setFlag('INIT_CLOSED', '1');
    assert.equal(lw.rotateInitToken({ valueHash: 'h2' }).ok, false);
    assert.equal(lw.getSecret('INIT_TOKEN').valueHash, 'h1');
  });
});

// ---------------------------------------------------------------- VAULT key source (startup stays locked)

const VAULT_ID = 'vault-test';
const VAULT_CREDENTIAL = 'cred-vault';
const fwd = (p) => p.replace(/\\/g, '/');
const ownerOf = (hex) => { const hex41 = deriveOwnerHex41(hex); return { hex41, base58: base58FromHex41(hex41) }; };

/** Synthetic vault for the harness key, an A-owned user + credential in the store, and a VAULT-only .env. */
function configureVault(f, { register = true, owner = true, writeEnvelope = true } = {}) {
  const vaultFile = path.join(f.root, 'private', 'vault', 'local-wallet.vault.json');
  if (writeEnvelope) {
    const envelope = createVault({
      privateKeyHex: TEST_KEY, prfInput: randomBytes(32), prfOutput: randomBytes(32), recoveryKey: randomBytes(32),
      vaultId: VAULT_ID, rpId: 'localhost', credentialId: VAULT_CREDENTIAL, deriveOwner: ownerOf, expectedOwner: ownerOf(TEST_KEY),
    });
    fs.mkdirSync(path.dirname(vaultFile), { recursive: true });
    fs.writeFileSync(vaultFile, JSON.stringify(envelope));
  }
  if (register) {
    const s = f.openStores(f.dbFile);
    const at = new Date().toISOString();
    s.sponsor.db.prepare('INSERT INTO lw_users (user_id, username, display_name, owner_hex41, created_at, disabled) VALUES (?,?,?,?,?,0)').run('u-vault', 'vault-user', 'Vault User', A, at);
    s.lw.insertCredential({ credentialId: VAULT_CREDENTIAL, userId: 'u-vault', publicKey: Buffer.from('public-key') });
    s.close();
  }
  const vaultLines = `${ENV_VAULT_FILE}="${fwd(vaultFile)}"\r\n${ENV_VAULT_ID}=${VAULT_ID}\r\n`;
  fs.writeFileSync(f.envFile, `${BASE_ENV}${owner ? `${ENV_OWNER}=${A58}\r\n` : ''}${vaultLines}`);
  return { vaultFile, vaultLines };
}

test('should inspect a VAULT config as readable and trusted but locked, without loading any key', async (t) => {
  const f = fixture(t);
  configureVault(f);
  const { report } = await inspect(f);
  assert.equal(report.keySource, 'VAULT');
  assert.equal(report.keyReadable, false);
  assert.equal(report.locked, true);
  assert.equal(report.vault.envelopeReadable, true);
  assert.equal(report.vault.bindingTrusted, true);
  assert.equal(report.vault.unlocked, false);
  assert.equal(report.vault.signerAvailable, false);
  assert.equal(report.owner.status, 'PASS');
  assert.equal(report.ok, true);
  assert.equal(report.ready, false, 'a locked vault is never ready to sign');
  assertNoKey('report', JSON.stringify(report));
  const lines = formatCheckLines(report).join('\n');
  assert.match(lines, /密钥来源：加密金库/);
  assert.match(lines, /金库信封：可读取/);
  assert.match(lines, /可信绑定：通过/);
  assert.match(lines, /钱包解锁：未解锁/);
  assert.match(lines, /签名器：不可用/);
  assert.match(lines, /就绪：否/);
});

test('should bootstrap a VAULT config locked: no signer, no lease, no init token; binding from server records', async (t) => {
  const f = fixture(t);
  configureVault(f);
  const s = f.openStores(f.dbFile);
  const boot = await bootstrap(f, s.lw);
  assert.equal(boot.configured, true);
  assert.equal(boot.enabled, false);
  assert.equal(boot.locked, true);
  assert.equal(boot.disabled.code, 'VAULT_LOCKED');
  assert.equal(boot.signer, undefined);
  assert.equal(s.lw.getLease(), null);
  assert.equal(fs.existsSync(f.initTokenFile), false);
  assert.deepEqual(boot.vaultState.trustedBinding, { vaultId: VAULT_ID, rpId: 'localhost', credentialId: VAULT_CREDENTIAL });
  assert.equal(boot.vaultState.unlocked, false);
});

function configureTronlink(f) {
  const iv = randomBytes(16);
  const salt = randomBytes(32);
  const k = createHash('sha256').update('synthetic-password<trlk>').digest('hex');
  const key = pbkdf2Sync(Buffer.from(k, 'utf8'), salt, 10_000, 32, 'sha256');
  const c = createCipheriv('aes-256-gcm', key, iv);
  const tree = { w: { addressDetails: { [A58]: { privateKey: TEST_KEY } } } };
  const data = Buffer.concat([c.update(JSON.stringify(tree), 'utf8'), c.final(), c.getAuthTag()]);
  const blob = {
    ...parseKeyringValue(JSON.stringify({ data: data.toString('base64'), iv: iv.toString('base64'), salt: salt.toString('base64') })),
    source: { type: 'TRONLINK_KEYRING', profile: 'Profile 29', extensionId: 'x', filesCopied: 1 },
  };
  return commitTronlinkImport({ blob, ownerHex41: A, profile: 'Profile 29', envFile: f.envFile, keyDir: f.keyDir, acl: f.acl });
}

test('should bootstrap a TRONLINK config locked but unlockable: owner A, no signer, no lease, no init token', async (t) => {
  const f = fixture(t);
  const written = configureTronlink(f);
  const s = f.openStores(f.dbFile);
  const boot = await bootstrap(f, s.lw);
  assert.equal(boot.configured, true);
  assert.equal(boot.enabled, false);
  assert.equal(boot.locked, true);
  assert.equal(boot.unlockable, true);
  assert.equal(boot.keySource, 'TRONLINK');
  assert.equal(boot.disabled, null);
  assert.deepEqual(boot.owner, { base58: A58, hex41: A });
  assert.equal(path.resolve(boot.tronlinkFile), path.resolve(written.keyringFile));
  assert.equal(boot.signer, undefined);
  assert.equal(s.lw.getLease(), null);
  assert.equal(fs.existsSync(f.initTokenFile), false);

  fs.writeFileSync(written.keyringFile, '{}');
  const broken = await bootstrap(f, s.lw);
  assert.equal(broken.unlockable, undefined);
  assert.equal(broken.disabled.code, 'TRONLINK_INVALID');
  assert.equal(broken.signer, undefined);
});

test('should keep a broken VAULT locked with its reason and never fall back to an existing raw key file', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  assert.ok(fs.existsSync(path.join(f.keyDir, KEY_FILE_NAME)), 'a working raw key file is on disk');
  const { vaultFile } = configureVault(f, { register: false, writeEnvelope: false });
  const s = f.openStores(f.dbFile);

  const missing = await bootstrap(f, s.lw);
  assert.equal(missing.disabled.code, 'VAULT_INVALID');
  assert.ok(missing.disabled.reasons.some((r) => r.includes('金库文件不存在')));
  assert.equal(missing.signer, undefined);
  assert.equal(missing.vaultState, null);
  assert.equal(s.lw.getLease(), null);

  fs.mkdirSync(path.dirname(vaultFile), { recursive: true });
  fs.writeFileSync(vaultFile, '{"project":"sync-node-tron","formatVersion":2}');
  const wrongVersion = await bootstrap(f, s.lw);
  assert.equal(wrongVersion.disabled.code, 'VAULT_INVALID');
  assert.deepEqual(wrongVersion.report.vault.codes, ['VAULT_VERSION_UNSUPPORTED']);
  assert.equal(wrongVersion.signer, undefined);
});

test('should keep a VAULT locked when its credential is not in the server account records', async (t) => {
  const f = fixture(t);
  configureVault(f, { register: false });
  const s = f.openStores(f.dbFile);
  const boot = await bootstrap(f, s.lw);
  assert.equal(boot.disabled.code, 'VAULT_INVALID');
  assert.deepEqual(boot.report.vault.codes, ['VAULT_CREDENTIAL_UNKNOWN']);
  assert.equal(boot.report.vault.envelopeReadable, true);
  assert.equal(boot.report.vault.bindingTrusted, false);
});

test('should refuse FILE + VAULT together without choosing either source', async (t) => {
  const f = fixture(t);
  await importFresh(f);
  const fileEnv = fs.readFileSync(f.envFile, 'utf8');
  const { vaultLines } = configureVault(f);
  fs.writeFileSync(f.envFile, fileEnv + vaultLines);
  const s = f.openStores(f.dbFile);
  const boot = await bootstrap(f, s.lw);
  assert.equal(boot.enabled, false);
  assert.equal(boot.disabled.code, 'CONFIG_INVALID');
  assert.equal(boot.signer, undefined);
  assert.equal(boot.report.keySource, null);
  assert.equal(boot.report.keyReadable, false, 'the raw key file is not loaded while the sources conflict');
  assert.equal(s.lw.getLease(), null);
});

test('should refuse a raw-key setup import next to a configured vault and write nothing', async (t) => {
  const f = fixture(t);
  configureVault(f, { register: false, owner: false });
  const before = fs.readFileSync(f.envFile, 'utf8');
  const { s, run } = setup(f, []);
  await assert.rejects(run, { code: 'VAULT_CONFIGURED' });
  assert.equal(s.asked.length, 0, 'no key prompt was shown');
  assert.equal(fs.readFileSync(f.envFile, 'utf8'), before);
  assert.equal(fs.existsSync(path.join(f.keyDir, KEY_FILE_NAME)), false);
});
