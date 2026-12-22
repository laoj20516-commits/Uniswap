import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pairingQrText} from '../scripts/pairing-qr.mjs';
import {pairingQrPng} from '../scripts/pairing-qr-display.mjs';

const require = createRequire(import.meta.url);
const {PNG} = require('pngjs');
const module = {exports: {}};
vm.runInNewContext(readFileSync(new URL('../web/pwa/jsQR.js', import.meta.url), 'utf8'), {
  module, exports: module.exports, console, Uint8Array, Uint8ClampedArray, Int32Array, Array, Object, Math, String, Error, parseInt, isNaN,
}, {filename: 'jsQR.js'});
const jsQR = module.exports;

test('should render a pairing QR that decodes to the same payload', async () => {
  const text = pairingQrText('https://syncnode.tail99c1b6.ts.net:8443', 'A'.repeat(43));
  const png = PNG.sync.read(await pairingQrPng(text));
  const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, {inversionAttempts: 'dontInvert'});
  assert.equal(decoded?.data, text);
});
