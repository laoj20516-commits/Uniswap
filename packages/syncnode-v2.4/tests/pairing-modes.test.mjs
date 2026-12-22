import fs from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodePairingImageText} from '../server/pairing-image.mjs';
import {pairingQrText} from '../scripts/pairing-qr.mjs';
import {pairingQrPng} from '../scripts/pairing-qr-display.mjs';
import {PAIRING_MODES, createPairingImport} from '../web/pwa/pairing-modes.js';

const origin = 'https://syncnode.tail99c1b6.ts.net:8443';

test('should reach the same ready state from image, AirDrop, and camera imports', () => {
  const code = 'A'.repeat(43);
  const text = pairingQrText(origin, code);
  for (const mode of PAIRING_MODES) {
    const importer = createPairingImport();
    importer.begin(mode);
    const accepted = importer.accept(text, origin);
    assert.equal(accepted.stop, true);
    assert.equal(importer.state.status, 'ready');
    assert.equal(importer.state.mode, mode);
    assert.deepEqual(importer.state.pairing, {origin, code});
  }
});

test('should decode an imported PNG without using the camera', async () => {
  const code = 'B'.repeat(43);
  const text = pairingQrText(origin, code);
  const decoded = decodePairingImageText(await pairingQrPng(text));
  const importer = createPairingImport();
  importer.begin('airdrop');
  importer.accept(decoded, origin);
  assert.equal(decoded, text);
  assert.equal(importer.state.status, 'ready');
  assert.equal(importer.state.pairing.code, code);
});

test('should keep the camera scan running until a pairing QR is accepted', () => {
  const importer = createPairingImport();
  importer.begin('camera');
  const ignored = importer.accept('not-a-pairing', origin);
  assert.equal(ignored.stop, false);
  assert.equal(importer.state.status, 'acquiring');
  importer.accept(pairingQrText(origin, 'C'.repeat(43)), 'https://other.example');
  assert.equal(importer.state.status, 'rejected');
  assert.equal(importer.state.pairing, null);
  const source = fs.readFileSync(new URL('../web/pwa/qr-scanner.js', import.meta.url), 'utf8');
  assert.match(source, /getUserMedia/);
  assert.match(source, /loadJsQr/);
});
