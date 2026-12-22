import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createRequire } from 'node:module';
import { parseKeyringValue } from '../scripts/local-wallet-tronlink-source.mjs';

const require = createRequire(import.meta.url);
const {
  normKey, normPhrase, fp, bpDecrypt, deriveK, parseBlob, keyringCiphertextSha256, extractKeyringRawScan, extractKeyring,
  keyringAccounts, keyringMnemonic, decryptKeystore, run,
} = require('../scripts/tl-keyring-match-verify.cjs');
const { readLine } = require('../scripts/tl-hidden-input.cjs');
const { bpEncrypt } = require('../scripts/tl-keyring-roundtrip.cjs');
const { keccak256 } = require('ethers');
const { ClassicLevel } = require('classic-level');

// Synthetic material only; nothing here belongs to a real wallet.
const PASSWORD = 'mv-synthetic-pw';
const PRIV = '11'.repeat(32);
const OTHER_PRIV = '22'.repeat(32);
const ADDRESS = 'TSyntheticAddressOne';
const KS_PASSWORD = 'ks-synthetic-pw';
const MNEMONIC = 'alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu';

const sha12 = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex').slice(0, 12);

// Synthetic keystore v3 (pbkdf2 + aes-128-ctr + keccak MAC) for a known private key.
function makeKeystore(privHex, password, { c = 1000 } = {}) {
  const salt = crypto.randomBytes(32);
  const iv = crypto.randomBytes(16);
  const dk = crypto.pbkdf2Sync(Buffer.from(password, 'utf8'), salt, c, 32, 'sha256');
  const cipher = crypto.createCipheriv('aes-128-ctr', dk.subarray(0, 16), iv);
  const ct = Buffer.concat([cipher.update(Buffer.from(privHex, 'hex')), cipher.final()]);
  const mac = keccak256(Buffer.concat([dk.subarray(16, 32), ct])).slice(2);
  return JSON.stringify({
    version: 3,
    address: '41' + '00'.repeat(20),
    crypto: {
      cipher: 'aes-128-ctr',
      cipherparams: { iv: iv.toString('hex') },
      ciphertext: ct.toString('hex'),
      kdf: 'pbkdf2',
      kdfparams: { c, dklen: 32, prf: 'hmac-sha256', salt: salt.toString('hex') },
      mac,
    },
  });
}

const keyringObject = (priv = PRIV, mnemonic = MNEMONIC) => ({
  wallet1: { mnemonicPhase: mnemonic, addressDetails: { [ADDRESS]: { privateKey: '0x' + priv.toUpperCase() } } },
});

function tmpDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** A real LevelDB with the given values written in order (later writes supersede earlier ones). */
async function makeDb(t, entries) {
  const dir = tmpDir(t, 'tl-mv-db-');
  const db = new ClassicLevel(dir, { valueEncoding: 'utf8' });
  await db.open();
  for (const [k, v] of entries) await db.put(k, v);
  await db.close();
  return dir;
}

async function walletDb(t, { priv = PRIV, password = PASSWORD } = {}) {
  const blob = await bpEncrypt(keyringObject(priv), deriveK(password));
  return { dir: await makeDb(t, [['keyring', JSON.stringify(blob)]]), blob };
}

/** Scripted answers for run(); records which prompts were asked. */
function scripted(answers) {
  const asked = [];
  const prompts = {};
  for (const name of ['password', 'choice', 'privateKey', 'keystorePath', 'keystorePassword', 'mnemonic']) {
    prompts[name] = async () => {
      asked.push(name);
      if (!(name in answers)) throw new Error(`unexpected prompt ${name}`);
      return answers[name];
    };
  }
  return { prompts, asked };
}

async function runWith(argv, answers) {
  const lines = [];
  const { prompts, asked } = scripted(answers);
  const code = await run(argv, { prompts, log: (s) => lines.push(s) });
  const text = lines.join('\n');
  return { code, text, asked, out: code === 2 ? null : JSON.parse(text) };
}

function assertNoSecrets(text, extra = []) {
  for (const secret of [PASSWORD, deriveK(PASSWORD), PRIV, OTHER_PRIV, KS_PASSWORD, MNEMONIC, ...extra]) {
    assert.equal(text.toLowerCase().includes(secret.toLowerCase()), false, 'output must not contain secret material');
  }
}

test('normKey / normPhrase normalize; fp is a stable 12-char sha256 prefix', () => {
  assert.equal(normKey(' 0xABcd '), 'abcd');
  assert.equal(normPhrase('  Alpha   BETA\tgamma\n'), 'alpha beta gamma');
  assert.equal(fp('hello'), sha12('hello'));
  assert.notEqual(fp('hello'), fp('world'));
});

test('parseBlob reads direct, double-encoded and embedded values, and refuses incomplete ones', async () => {
  const blob = await bpEncrypt({ x: 1 }, deriveK('p'));
  assert.deepEqual(parseBlob(JSON.stringify(blob)), blob);
  assert.deepEqual(parseBlob(JSON.stringify(JSON.stringify(blob))), blob);
  assert.deepEqual(parseBlob(`prefix ${JSON.stringify(blob)} suffix`), blob);
  assert.equal(parseBlob(JSON.stringify({ data: 'x' })), null);
  assert.equal(parseBlob('garbage'), null);
});

test('keyringCiphertextSha256 equals the /local-wallet sourceVersion digest for both storage encodings', async () => {
  const blob = await bpEncrypt({ x: 1 }, deriveK('p'));
  for (const stored of [JSON.stringify(blob), JSON.stringify(JSON.stringify(blob))]) {
    assert.equal(keyringCiphertextSha256(parseBlob(stored)), parseKeyringValue(stored).ciphertextSha256);
  }
});

test('extractKeyring reads the newest keyring from a real ClassicLevel DB', async (t) => {
  const oldBlob = await bpEncrypt(keyringObject(OTHER_PRIV), deriveK('old-pw'));
  const newBlob = await bpEncrypt(keyringObject(PRIV), deriveK(PASSWORD));
  const dir = await makeDb(t, [['keyring', JSON.stringify(oldBlob)], ['other', 'x'], ['keyring', JSON.stringify(newBlob)]]);

  const got = await extractKeyring(dir);
  assert.deepEqual(got, newBlob);
  assert.deepEqual(JSON.parse(await bpDecrypt(got, deriveK(PASSWORD))), keyringObject(PRIV));
});

test('extractKeyring falls back to the raw byte scan when LevelDB cannot open; null when nothing is found', async (t) => {
  const blob = await bpEncrypt(keyringObject(), deriveK(PASSWORD));
  const rawOnly = tmpDir(t, 'tl-mv-raw-');
  fs.writeFileSync(path.join(rawOnly, '000001.log'), `x keyring ${JSON.stringify(blob)} y`, 'latin1');
  assert.deepEqual(extractKeyringRawScan(rawOnly), blob);
  assert.deepEqual(await extractKeyring(rawOnly), blob);

  const empty = await makeDb(t, [['other', 'x']]);
  assert.equal(await extractKeyring(empty), null);
});

test('keyringAccounts and keyringMnemonic read the decrypted keyring', () => {
  assert.deepEqual(keyringAccounts(keyringObject()), { [ADDRESS]: PRIV });
  assert.equal(keyringMnemonic(keyringObject()), MNEMONIC);
  assert.deepEqual(keyringAccounts(null), {});
  assert.equal(keyringMnemonic({ w: { addressDetails: {} } }), null);
});

test('decryptKeystore recovers the private key and rejects a wrong password', () => {
  const ks = makeKeystore(PRIV, KS_PASSWORD);
  assert.equal(decryptKeystore(ks, KS_PASSWORD), PRIV);
  assert.throws(() => decryptKeystore(ks, 'nope'), /MAC mismatch/);
});

test('run: a matching private key gives MATCH, exit 0, its fingerprint, and no plaintext secret', async (t) => {
  const { dir, blob } = await walletDb(t);
  const r = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: '0x' + PRIV.toUpperCase() });

  assert.equal(r.code, 0);
  assert.equal(r.out.verdict, 'MATCH');
  assert.equal(r.out.keyringDecrypted, true);
  assert.deepEqual(r.out.keyringAccounts, [ADDRESS]);
  assert.deepEqual(r.out.privateKey, { provided: true, valid: true, match: true, matchedAddress: ADDRESS, fp: sha12(PRIV) });
  assert.equal(r.out.keyringBlob.source, 'leveldb');
  assert.equal('note' in r.out.keyringBlob, false);
  assert.equal(r.out.keyringBlob.ciphertextSha256, keyringCiphertextSha256(blob));
  assert.equal(r.out.secretsPersisted, false);
  assertNoSecrets(r.text);
});

test('run: other private key, malformed key, and wrong password each fail with exit 1', async (t) => {
  const { dir } = await walletDb(t);

  const other = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: OTHER_PRIV });
  assert.equal(other.code, 1);
  assert.equal(other.out.verdict, 'NO_MATCH');
  assert.equal(other.out.privateKey.matchedAddress, null);
  assert.equal(other.out.privateKey.fp, sha12(OTHER_PRIV));
  assertNoSecrets(other.text);

  const malformed = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: 'abc' });
  assert.equal(malformed.code, 1);
  assert.equal(malformed.out.verdict, 'INVALID_INPUT');
  assert.equal('fp' in malformed.out.privateKey, false);
  assert.match(malformed.out.privateKey.problem, /^WRONG_LENGTH：3 位/);

  const nonHex = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: `PRIVATE_KEY=${PRIV}` });
  assert.match(nonHex.out.privateKey.problem, /^NON_HEX：.*共 76 个字符/);
  assertNoSecrets(nonHex.text);

  const empty = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: '   ' });
  assert.match(empty.out.privateKey.problem, /^EMPTY/);

  const quoted = await runWith([dir], { password: PASSWORD, choice: '1', privateKey: ` "0x${PRIV}" ` });
  assert.equal(quoted.out.verdict, 'MATCH', 'surrounding quotes are not part of the key');

  const wrongPw = await runWith([dir], { password: 'wrong-pw' });
  assert.equal(wrongPw.code, 1);
  assert.equal(wrongPw.out.verdict, 'DECRYPT_FAILED');
  assert.equal(wrongPw.out.keyringDecrypted, false);
  assert.deepEqual(wrongPw.asked, ['password'], 'no material is asked for after a failed unlock');
  assert.equal('keyringAccounts' in wrongPw.out, false);
  assertNoSecrets(wrongPw.text, ['wrong-pw']);
});

test('run: Keystore file match with fingerprint, wrong Keystore password, missing file, unknown choice', async (t) => {
  const { dir } = await walletDb(t);
  const ksFile = path.join(tmpDir(t, 'tl-mv-ks-'), 'keystore.json');
  fs.writeFileSync(ksFile, makeKeystore(PRIV, KS_PASSWORD));

  const match = await runWith([dir], { password: PASSWORD, choice: '2', keystorePath: `"${ksFile}"`, keystorePassword: KS_PASSWORD });
  assert.equal(match.code, 0);
  assert.equal(match.out.verdict, 'MATCH');
  assert.equal(match.out.material, 'KEYSTORE');
  assert.equal(match.out.keystore.matchedKeyringAddress, ADDRESS);
  assert.equal(match.out.keystore.fp, sha12(PRIV));
  assertNoSecrets(match.text);

  const wrongKs = await runWith([dir], { password: PASSWORD, choice: '2', keystorePath: ksFile, keystorePassword: 'nope' });
  assert.equal(wrongKs.code, 1);
  assert.equal(wrongKs.out.verdict, 'KEYSTORE_NOT_DECRYPTED');
  assert.equal(wrongKs.out.keystore.decrypted, false);
  assert.equal('fp' in wrongKs.out.keystore, false);

  const missing = await runWith([dir], { password: PASSWORD, choice: '2', keystorePath: ksFile + '.missing' });
  assert.equal(missing.out.verdict, 'INVALID_INPUT');
  assert.deepEqual(missing.asked, ['password', 'choice', 'keystorePath']);

  const unknown = await runWith([dir], { password: PASSWORD, choice: '4' });
  assert.equal(unknown.out.verdict, 'INVALID_INPUT');
});

test('run: mnemonic compares after normalization and reports both fingerprints', async (t) => {
  const { dir } = await walletDb(t);

  const match = await runWith([dir], { password: PASSWORD, choice: '3', mnemonic: `  ${MNEMONIC.toUpperCase().replace(/ /g, '   ')} ` });
  assert.equal(match.code, 0);
  assert.equal(match.out.verdict, 'MATCH');
  assert.deepEqual(match.out.mnemonic, {
    provided: true, valid: true, keyringHasMnemonic: true, match: true, keyringFp: sha12(MNEMONIC), inputFp: sha12(MNEMONIC),
  });
  assertNoSecrets(match.text);

  const other = await runWith([dir], { password: PASSWORD, choice: '3', mnemonic: 'one two three' });
  assert.equal(other.code, 1);
  assert.equal(other.out.verdict, 'NO_MATCH');
  assert.equal(other.out.mnemonic.keyringFp, sha12(MNEMONIC));
  assert.equal(other.out.mnemonic.inputFp, sha12('one two three'));

  const blank = await runWith([dir], { password: PASSWORD, choice: '3', mnemonic: '   ' });
  assert.equal(blank.out.verdict, 'INVALID_INPUT');
});

test('run: a keyring found only by the raw byte scan is labelled as such', async (t) => {
  const blob = await bpEncrypt(keyringObject(), deriveK(PASSWORD));
  const rawOnly = tmpDir(t, 'tl-mv-raw-');
  fs.writeFileSync(path.join(rawOnly, '000001.log'), `x keyring ${JSON.stringify(blob)} y`, 'latin1');

  const r = await runWith([rawOnly], { password: PASSWORD, choice: '1', privateKey: PRIV });
  assert.equal(r.out.verdict, 'MATCH');
  assert.equal(r.out.keyringBlob.source, 'raw-scan');
  assert.match(r.out.keyringBlob.note, /原始字节扫描/);
  assertNoSecrets(r.text);
});

test('run: no keyring, missing directory, or wrong argument count', async (t) => {
  const empty = await makeDb(t, [['other', 'x']]);
  await assert.rejects(runWith([empty], {}), (e) => e.code === 'NO_KEYRING');
  await assert.rejects(runWith([path.join(empty, 'missing')], {}), (e) => e.code === 'NO_DATABASE');

  for (const argv of [[], [empty, '--env']]) {
    const r = await runWith(argv, {});
    assert.equal(r.code, 2);
    assert.deepEqual(r.asked, []);
  }
});

function fakeTty() {
  const stdin = new EventEmitter();
  stdin.isTTY = true;
  stdin.rawModes = [];
  stdin.setRawMode = (on) => stdin.rawModes.push(on);
  stdin.resume = () => {};
  stdin.pause = () => {};
  const written = [];
  const stderr = { write: (s) => { written.push(String(s)); return true; } };
  return { stdin, stderr, echoed: () => written.join('') };
}

test('tl-hidden-input: hidden input is never echoed and raw mode is restored', async () => {
  const tty = fakeTty();
  const answer = readLine('PW: ', { hidden: true, stdin: tty.stdin, stderr: tty.stderr });
  tty.stdin.emit('data', Buffer.from('se'));
  tty.stdin.emit('data', Buffer.from('\u007f'));
  tty.stdin.emit('data', Buffer.from('cret\r'));

  assert.equal(await answer, 'scret');
  assert.equal(tty.echoed(), 'PW: \n');
  assert.deepEqual(tty.stdin.rawModes, [true, false]);
  assert.equal(tty.stdin.listenerCount('data'), 0);
});

test('tl-hidden-input: bracketed-paste markers and arrow keys are not part of the input', async () => {
  const tty = fakeTty();
  const answer = readLine('Key: ', { hidden: true, stdin: tty.stdin, stderr: tty.stderr });
  tty.stdin.emit('data', Buffer.from(`\u001b[200~${PRIV.slice(0, 30)}`));
  tty.stdin.emit('data', Buffer.from(`${PRIV.slice(30)}\u001b[201~`));
  tty.stdin.emit('data', Buffer.from('\u001b[D\u001b'));
  tty.stdin.emit('data', Buffer.from('[C\r'));

  assert.equal(await answer, PRIV);
  assert.equal(tty.echoed(), 'Key: \n');
});

test('tl-hidden-input: visible input echoes; Ctrl+C aborts; non-interactive stdin is refused', async () => {
  const visible = fakeTty();
  const path_ = readLine('Path: ', { hidden: false, stdin: visible.stdin, stderr: visible.stderr });
  visible.stdin.emit('data', Buffer.from('ab\u007fc\r'));
  assert.equal(await path_, 'ac');
  assert.equal(visible.echoed(), 'Path: ab\b \bc\n');

  const aborted = fakeTty();
  const pending = readLine('PW: ', { stdin: aborted.stdin, stderr: aborted.stderr });
  aborted.stdin.emit('data', Buffer.from('x\u0003'));
  await assert.rejects(pending, (e) => e.code === 'ABORTED');
  assert.deepEqual(aborted.stdin.rawModes, [true, false]);

  await assert.rejects(readLine('PW: ', { stdin: { isTTY: false }, stderr: visible.stderr }), (e) => e.code === 'NOT_INTERACTIVE');
});
