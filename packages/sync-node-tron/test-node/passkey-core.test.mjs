import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { generateKeyPairSync, sign as cryptoSign } from 'node:crypto';
import { P256_N, webAuthnAuthenticatorData } from '../scripts/account-core.mjs';
import {
  FLAG_BE,
  FLAG_BS,
  FLAG_UP,
  FLAG_UV,
  assertionProblems,
  base64urlOfHex,
  clientDataJSONProblems,
  p256KeyFromSpki,
  p256SignatureFromDer,
} from '../scripts/passkey-core.mjs';

const require = createRequire(import.meta.url);
const { ethers } = require('ethers');

const keyPair = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const hex = (buf) => '0x' + Buffer.from(buf).toString('hex');

test('should read (qx, qy) from a P-256 SPKI and refuse other keys', () => {
  const { publicKey } = keyPair();
  const jwk = publicKey.export({ format: 'jwk' });
  const key = p256KeyFromSpki(hex(publicKey.export({ format: 'der', type: 'spki' })));
  assert.equal(key.qx, hex(Buffer.from(jwk.x, 'base64url')));
  assert.equal(key.qy, hex(Buffer.from(jwk.y, 'base64url')));
  const k1 = generateKeyPairSync('ec', { namedCurve: 'secp256k1' }).publicKey.export({ format: 'der', type: 'spki' });
  assert.throws(() => p256KeyFromSpki(hex(k1)), /P-256/);
  assert.throws(() => p256KeyFromSpki(hex(publicKey.export({ format: 'der', type: 'spki' })).slice(0, -2)), /P-256/);
  assert.throws(() => p256KeyFromSpki('0xzz'), /P-256/);
});

test('should parse the DER signature an authenticator returns into the same (r, s) as IEEE P1363', () => {
  const { privateKey } = keyPair();
  for (let i = 0; i < 16; i += 1) {
    const msg = Buffer.from(`message ${i}`);
    const der = cryptoSign('sha256', msg, { key: privateKey, dsaEncoding: 'der' });
    const { r, s } = p256SignatureFromDer(hex(der));
    assert.ok(r > 0n && r < P256_N && s > 0n && s < P256_N);
    // Re-encoding (r, s) as P1363 must verify as the same signature.
    const p1363 = Buffer.from(r.toString(16).padStart(64, '0') + s.toString(16).padStart(64, '0'), 'hex');
    assert.equal(require('node:crypto').verify('sha256', msg, { key: privateKey, dsaEncoding: 'ieee-p1363' }, p1363), true);
  }
});

test('should refuse malformed DER signatures', () => {
  const int = (v) => {
    const b = v.toString(16).padStart(2, '0');
    const body = (parseInt(b.slice(0, 2), 16) & 0x80 ? '00' : '') + (b.length % 2 ? '0' + b : b);
    return '02' + (body.length / 2).toString(16).padStart(2, '0') + body;
  };
  const seq = (body) => '0x30' + (body.length / 2).toString(16).padStart(2, '0') + body;
  assert.deepEqual(p256SignatureFromDer(seq(int(5n) + int(7n))), { r: 5n, s: 7n });
  assert.throws(() => p256SignatureFromDer(seq(int(5n) + int(7n)) + '00'), /DER SEQUENCE/);
  assert.throws(() => p256SignatureFromDer(seq(int(5n) + int(7n) + '0500')), /trailing/);
  assert.throws(() => p256SignatureFromDer(seq('0202' + '0005' + int(7n))), /not minimal/);
  assert.throws(() => p256SignatureFromDer(seq('020185' + int(7n))), /negative/);
  assert.throws(() => p256SignatureFromDer(seq(int(0n) + int(7n))), /out of range/);
  assert.throws(() => p256SignatureFromDer(seq(int(P256_N) + int(7n))), /out of range|length/);
});

test('should accept only an assertion over the digest, for an allowed origin and the rpId, with UP and UV', () => {
  const digest = ethers.id('sync-account digest');
  const origin = 'http://localhost:8792';
  const clientDataJSON = `{"type":"webauthn.get","challenge":"${base64urlOfHex(digest)}","origin":"${origin}","crossOrigin":false}`;
  const auth = (flags, rpId = 'localhost') => webAuthnAuthenticatorData(ethers, { rpId, flags, signCount: 0 });
  const ok = { authenticatorData: auth(FLAG_UP | FLAG_UV), clientDataJSON, challenge: digest, origins: [origin], rpId: 'localhost' };
  assert.deepEqual(assertionProblems(ethers, ok), []);
  assert.deepEqual(assertionProblems(ethers, { ...ok, authenticatorData: auth(FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS) }), []);
  assert.deepEqual(assertionProblems(ethers, { ...ok, origins: undefined, originHashes: [ethers.id(origin)] }), []);

  const problems = (patch) => assertionProblems(ethers, { ...ok, ...patch }).join('; ');
  assert.match(problems({ challenge: ethers.id('other') }), /does not start with/);
  assert.match(problems({ origins: ['http://localhost:8780'] }), /not allowed/);
  assert.match(problems({ origins: [] }), /not allowed/);
  assert.match(problems({ rpId: 'example.com' }), /rpIdHash/);
  assert.match(problems({ authenticatorData: auth(FLAG_UP) }), /UV/);
  assert.match(problems({ authenticatorData: auth(FLAG_UV) }), /UP/);
  assert.match(problems({ authenticatorData: auth(FLAG_UP | FLAG_UV | FLAG_BS) }), /BS/);
  assert.match(problems({ authenticatorData: auth(FLAG_UP | FLAG_UV).slice(0, 70) }), /37 bytes/);
  assert.match(problems({ clientDataJSON: clientDataJSON.replace('webauthn.get', 'webauthn.create') }), /does not start with/);
  assert.match(problems({ clientDataJSON: clientDataJSON.replace('false', 'true') }), /crossOrigin/);
  // Still a JSON object a parser would accept, but not the prefix the contract authorizes from.
  assert.match(problems({ clientDataJSON: JSON.stringify({ challenge: base64urlOfHex(digest), type: 'webauthn.get', origin }) }), /does not start with/);
  // Bytes after the authorized prefix are not interpreted.
  assert.deepEqual(assertionProblems(ethers, { ...ok, clientDataJSON: clientDataJSON.replace('}', ',"note":"é"}') }), []);
});

test('should give the same verdict as P256Native.checkClientData on every shared vector', () => {
  const vectors = JSON.parse(fs.readFileSync(new URL('../test/fixtures/webauthn-client-data-vectors.json', import.meta.url), 'utf8'));
  assert.equal(vectors.names.length, vectors.clientDataJSON.length);
  assert.equal(vectors.names.length, vectors.accept.length);
  assert.deepEqual(
    vectors.origins.map((o) => ethers.keccak256(ethers.toUtf8Bytes(o))),
    vectors.allowedOriginHashes,
  );
  vectors.names.forEach((name, i) => {
    const problems = clientDataJSONProblems(ethers, {
      clientDataJSON: vectors.clientDataJSON[i],
      challenge: vectors.challenge,
      originHashes: vectors.allowedOriginHashes,
    });
    assert.equal(problems.length === 0, vectors.accept[i], `${name}: ${problems.join('; ')}`);
  });
});
