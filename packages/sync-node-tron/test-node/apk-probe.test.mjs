import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  dexStrings, boundedDigitCount, probeBuffers, probeApkBuffer,
} = require('../scripts/apk-probe.cjs');

function dexWithStrings(strings) {
  const blobs = strings.map((s) => Buffer.concat([Buffer.from([Buffer.byteLength(s)]), Buffer.from(`${s}\0`, 'utf8')]));
  const tableOff = 0x70;
  const dataOff = tableOff + strings.length * 4;
  const buf = Buffer.alloc(dataOff + blobs.reduce((n, b) => n + b.length, 0));
  buf.write('dex\n035\0', 0, 'latin1');
  buf.writeUInt32LE(strings.length, 0x38);
  buf.writeUInt32LE(tableOff, 0x3c);
  let cursor = dataOff;
  blobs.forEach((blob, i) => {
    buf.writeUInt32LE(cursor, tableOff + i * 4);
    blob.copy(buf, cursor);
    cursor += blob.length;
  });
  return buf;
}

function zip(files) {
  const locals = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const body = zlib.deflateRawSync(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(body.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    locals.push(lh, nameBuf, body);
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(body.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += lh.length + nameBuf.length + body.length;
  }
  const localPart = Buffer.concat(locals);
  const centralPart = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralPart.length, 12);
  eocd.writeUInt32LE(localPart.length, 16);
  return Buffer.concat([localPart, centralPart, eocd]);
}

test('dexStrings reads the string ids table', () => {
  const dex = dexWithStrings(['AndroidKeyStore', 'PBEWithSHAAnd3KeyTripleDES']);
  assert.deepEqual(dexStrings(dex), ['AndroidKeyStore', 'PBEWithSHAAnd3KeyTripleDES']);
});

test('boundedDigitCount ignores a digit that is part of a longer run', () => {
  const text = '000102030405060708091011121314151617181920 n=8192;';
  assert.equal(boundedDigitCount(text, '8192'), 1);
  assert.equal(boundedDigitCount('181920', '8192'), 0);
});

test('probeBuffers keeps the app keystore class and the struct window, and drops the library catalog', () => {
  const dex = dexWithStrings([
    'Lorg/consenlabs/imtoken/nativemodule/tcx/BiometricProtectedData;',
    'PBEWithSHAAnd3KeyTripleDES',
    'setUserAuthenticationRequired',
  ]);
  const so = Buffer.from(
    'noise cprfdklenstruct Pbkdf2Params with 4 elementsnprstruct SCryptParams with 5 elements tail',
    'latin1',
  );
  const report = probeBuffers({ dex, so });
  assert.ok(report.dexFocused.includes('setUserAuthenticationRequired'));
  assert.ok(report.dexFocused.some((s) => s.includes('BiometricProtectedData')));
  assert.equal(report.dexFocused.some((s) => s.includes('PBEWithSHA')), false);
  assert.match(report.windows['struct Pbkdf2Params'], /cprfdklenstruct Pbkdf2Params with 4 elements/);
  assert.equal(report.windows['aes-128-ctr'], null);
});

test('probeApkBuffer reads the named entries out of a zip', () => {
  const dex = dexWithStrings(['AES/CBC/PKCS7Padding']);
  const so = Buffer.from('aes-128-ctr hmac-sha256', 'latin1');
  const apk = zip([
    { name: 'classes6.dex', data: dex },
    { name: 'lib/arm64-v8a/libtcx.so', data: so },
  ]);
  const report = probeApkBuffer(apk);
  assert.equal(report.dexStatus, 'ok');
  assert.equal(report.soStatus, 'ok');
  assert.deepEqual(report.dexFocused, ['AES/CBC/PKCS7Padding']);
  assert.match(report.windows['aes-128-ctr'], /hmac-sha256/);
});
