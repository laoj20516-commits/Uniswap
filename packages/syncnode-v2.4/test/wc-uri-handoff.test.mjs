import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, it } from 'node:test';
import {
  isWalletConnectUri,
  launchWalletConnectUri,
  consumeWcUriInsideTronLink,
  autoHandoffWcToTronLink,
  launchR548Executor,
  acceptWcQrScan,
  sanitizeWcUri,
  isLikelyTelegramWebView,
  buildWcQrImageUrl,
} from '../web/pwa/wc-uri-handoff.js';
import { buildWcActiveQrImageUrl } from '../web/pwa/wc-pairing-image.js';
import {
  buildSyncNodeWcNileDappHref,
  buildSyncNodeMigrationDappHref,
  isTronLinkInAppBrowser,
} from '../web/pwa/tronlink-open.js';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode');
const { PNG } = require('pngjs');
const jsQrModule = { exports: {} };
vm.runInNewContext(readFileSync(new URL('../web/pwa/jsQR.js', import.meta.url), 'utf8'), {
  module: jsQrModule,
  exports: jsQrModule.exports,
  console,
  Uint8Array,
  Uint8ClampedArray,
  Int32Array,
  Array,
  Object,
  Math,
  String,
  Error,
  parseInt,
  isNaN,
}, { filename: 'jsQR.js' });
const jsQR = jsQrModule.exports;

const OK =
  'wc:a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4@2?relay-protocol=irn&symKey=0123456789abcdef0123456789abcdef';

describe('wc-uri-handoff', () => {
  it('should accept and reject WalletConnect URI shapes', () => {
    assert.equal(isWalletConnectUri(OK), true);
    assert.equal(isWalletConnectUri('https://example.com'), false);
    assert.equal(isWalletConnectUri('wc:short'), false);
  });

  it('should sanitize long URIs for display', () => {
    assert.ok(sanitizeWcUri(OK).endsWith('…'));
  });

  it('should detect Telegram WebView UA', () => {
    assert.equal(isLikelyTelegramWebView('Mozilla/5.0 Telegram'), true);
    assert.equal(isLikelyTelegramWebView('Mozilla/5.0 (iPhone) Safari'), false);
  });

  it('should build QR image URL on workflow origin', () => {
    const url = buildWcQrImageUrl('https://syncnode.example:8443', OK);
    assert.ok(url.startsWith('https://syncnode.example:8443/api/walletconnect/qr.png?uri='));
  });

  it('should build active-qr URL like pairing-image (no uri query)', () => {
    assert.equal(
      buildWcActiveQrImageUrl('https://syncnode.example:8443/workflow/'),
      'https://syncnode.example:8443/api/walletconnect/active-qr.png',
    );
    assert.equal(buildWcActiveQrImageUrl('not-a-url'), null);
  });

  it('should skip in-TronLink consume when not in wallet', () => {
    assert.equal(isTronLinkInAppBrowser(), false);
    const out = consumeWcUriInsideTronLink(OK, { assign: () => { throw Error('no'); } });
    assert.equal(out.launched, false);
    assert.equal(out.error, 'NOT_IN_TRONLINK');
  });

  it('should force-consume wc uri when forced', () => {
    const seen = [];
    const out = consumeWcUriInsideTronLink(OK, {
      force: true,
      assign: (href) => { seen.push(href); },
      iframe: false,
    });
    assert.equal(out.launched, true);
    assert.equal(out.handoff, 'in_tronlink_wc_assign');
    assert.deepEqual(seen, [OK]);
  });

  it('should also mount a hidden iframe for in-wallet wc consume', () => {
    const appended = [];
    const fakeDoc = {
      body: { appendChild: (el) => { appended.push(el); } },
      createElement: (tag) => ({ tag, setAttribute() {}, src: '' }),
    };
    consumeWcUriInsideTronLink(OK, {
      force: true,
      assign: () => {},
      document: fakeDoc,
    });
    assert.equal(appended.length, 1);
    assert.equal(appended[0].src, OK);
  });

  it('should build official Open DApp href for wc-nile like migration-ready', () => {
    const href = buildSyncNodeWcNileDappHref('https://syncnode.example:8443', {
      workflowOrigin: 'https://syncnode.example:8443',
    });
    assert.match(href, /^tronlinkoutside:\/\/pull\.activity\?param=/);
    const param = JSON.parse(new URL(href).searchParams.get('param'));
    assert.equal(param.action, 'open');
    assert.equal(param.protocol, 'TronLink');
    assert.equal(param.version, '1.0');
    const page = new URL(param.url);
    assert.equal(page.pathname, '/pwa/wc-nile.html');
    assert.equal(page.searchParams.get('autorun'), '1');
    assert.equal(page.searchParams.get('inTronLink'), '1');
  });

  it('should assign a valid wc URI with MetaMask warning from Safari', () => {
    const seen = [];
    const out = launchWalletConnectUri(OK, { assign: (href) => { seen.push(href); } });
    assert.equal(out.launched, true);
    assert.equal(out.warning, 'GENERIC_WC_SCHEME_MAY_OPEN_METAMASK');
    assert.deepEqual(seen, [OK]);
  });

  it('should accept WalletConnect QR payload like pairing scan', () => {
    assert.equal(acceptWcQrScan('not-a-qr').stop, false);
    assert.deepEqual(acceptWcQrScan(OK), { stop: true, uri: OK });
  });

  it('should decode a WalletConnect PNG with jsQR like onboarding', async () => {
    const png = PNG.sync.read(await QRCode.toBuffer(OK, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 320,
      color: { dark: '#000000', light: '#ffffff' },
    }));
    const decoded = jsQR(new Uint8ClampedArray(png.data), png.width, png.height, {
      inversionAttempts: 'dontInvert',
    });
    assert.equal(decoded?.data, OK);
    assert.equal(acceptWcQrScan(decoded.data).stop, true);
  });

  it('should keep WalletConnect QR as the baseline handoff', () => {
    const out = autoHandoffWcToTronLink(OK);
    assert.equal(out.launched, true);
    assert.equal(out.handoff, 'wc_qr_ready');
    assert.equal(out.method, 'wc_qr');
  });

  it('should launch R548 executor without a wc URI', () => {
    const seen = [];
    const out = launchR548Executor('https://syncnode.example:8443', {
      inTronLink: true,
      assign: (href) => { seen.push(href); },
    });
    assert.equal(out.handoff, 'in_tronlink_r548_executor');
    assert.match(seen[0], /\/pwa\/tronlink-migration-ready\.html/);
    const official = buildSyncNodeMigrationDappHref('https://syncnode.example:8443');
    const param = JSON.parse(new URL(official).searchParams.get('param'));
    assert.equal(new URL(param.url).pathname, '/pwa/tronlink-migration-ready.html');
  });
});
