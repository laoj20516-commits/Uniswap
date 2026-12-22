import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  toBytes, newPrfInput, buildPrfGetExtension, prfResultProblems, prfOutputBytes, PrfError, PRF_BYTES,
} from '../scripts/local-wallet-prf.mjs';

const same = (a, b) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).equals(Buffer.from(b.buffer, b.byteOffset, b.byteLength));

test('toBytes views ArrayBuffer, TypedArray, DataView and canonical base64 as Uint8Array', () => {
  const buf = crypto.randomBytes(32);
  assert.ok(same(toBytes(buf), buf));
  assert.ok(same(toBytes(new Uint8Array(buf)), buf));
  assert.ok(same(toBytes(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)), buf));
  assert.ok(same(toBytes(new DataView(buf.buffer, buf.byteOffset, buf.length)), buf));
  assert.ok(same(toBytes(buf.toString('base64')), buf));
  assert.equal(toBytes(undefined).length, 0);
});

test('toBytes rejects non-canonical base64 instead of decoding it loosely', () => {
  const s = crypto.randomBytes(32).toString('base64');
  for (const bad of [s.replace(/=$/, ''), s.replace('=', '*'), ` ${s}`, 'A'.repeat(42) + 'B=', crypto.randomBytes(32).toString('base64url')]) {
    assert.equal(toBytes(bad).length, 0, bad);
  }
});

test('newPrfInput is 32 bytes and buildPrfGetExtension requires exactly 32 bytes', () => {
  assert.equal(PRF_BYTES, 32);
  const input = newPrfInput();
  assert.ok(input instanceof Uint8Array);
  assert.equal(input.length, 32);
  const ext = buildPrfGetExtension(input);
  assert.ok(ext.prf.eval.first instanceof Uint8Array);
  assert.ok(same(ext.prf.eval.first, input));
  assert.notEqual(ext.prf.eval.first, input, 'extension gets its own copy');
  assert.throws(() => buildPrfGetExtension(''), /exactly 32/);
  assert.throws(() => buildPrfGetExtension(crypto.randomBytes(16)), /exactly 32/);
  assert.throws(() => buildPrfGetExtension(crypto.randomBytes(48)), /exactly 32/);
});

test('prfResultProblems accepts exactly 32 bytes and rejects missing, disabled, short and long', () => {
  assert.deepEqual(prfResultProblems({ prf: { results: { first: crypto.randomBytes(32) } } }), []);
  assert.match(prfResultProblems({})[0], /no prf extension/);
  assert.match(prfResultProblems({ prf: { enabled: false } })[0], /not enabled/);
  assert.match(prfResultProblems({ prf: { results: {} } })[0], /results\.first is missing/);
  assert.match(prfResultProblems({ prf: { results: { first: crypto.randomBytes(16) } } })[0], /16 bytes, need exactly 32/);
  assert.match(prfResultProblems({ prf: { results: { first: crypto.randomBytes(48) } } })[0], /48 bytes, need exactly 32/);
});

test('prfOutputBytes returns an exactly-32-byte copy or throws (never truncates, never a weaker secret)', () => {
  const out = crypto.randomBytes(32);
  const got = prfOutputBytes({ prf: { results: { first: out.buffer.slice(out.byteOffset, out.byteOffset + 32) } } });
  assert.ok(got instanceof Uint8Array);
  assert.equal(got.length, 32);
  assert.ok(same(got, out));

  assert.throws(() => prfOutputBytes({}), PrfError);
  assert.throws(() => prfOutputBytes({ prf: { results: { first: crypto.randomBytes(16) } } }), /exactly 32/);
  assert.throws(() => prfOutputBytes({ prf: { results: { first: crypto.randomBytes(48) } } }), /exactly 32/);
  assert.throws(() => prfOutputBytes({ userHandle: 'abc', id: 'cred' }), /PRF/);
});
