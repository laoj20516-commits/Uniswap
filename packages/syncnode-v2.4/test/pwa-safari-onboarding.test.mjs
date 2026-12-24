import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, createPublicKey, generateKeyPairSync, sign, verify} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {canonical, bytesToBase64, sha256Hex} from '../web/pwa/canonical.js';
import {matchesExpectedOwner, validateV3} from '../web/pwa/keystore-v3.js';
import {spkiFromRawPublicKey} from '../web/pwa/device-p256.js';

test('sha256Hex hashes Uint8Array as raw bytes (not TextEncoder stringification)', async () => {
  const spki = Uint8Array.from([0x30, 0x59, 0x30, 0x13]);
  const fromBytes = await sha256Hex(spki);
  const fromNode = createHash('sha256').update(Buffer.from(spki)).digest('hex');
  const wrongStringified = createHash('sha256').update(Buffer.from(Array.from(spki).join(','), 'utf8')).digest('hex');
  assert.equal(fromBytes, fromNode);
  assert.notEqual(fromBytes, wrongStringified);
  assert.equal(await sha256Hex('abc'), createHash('sha256').update('abc', 'utf8').digest('hex'));
});

test('PWA canonical matches sorted-key JCS shape used by enroll/deposit envelopes', () => {
  assert.equal(canonical({b: 1, a: 2}), '{"a":2,"b":1}');
  assert.equal(canonical({action: 'enroll', code: 'x', publicKey: 'y'}), '{"action":"enroll","code":"x","publicKey":"y"}');
  assert.throws(() => canonical({n: 1.5}), /Noncanonical number/);
  assert.throws(() => canonical({n: -0}), /Noncanonical number/);
});

test('PWA validateV3 rejects plaintext secrets and matches Owner only via server-provided expected', () => {
  assert.throws(() => validateV3('not-json'), /不是 TronLink V3 Keystore/);
  assert.throws(() => validateV3(JSON.stringify({version: 3, privateKey: 'x'})), /明文秘密/);
  const owner = {
    base58: 'TDynamicOwnerFixtureAddressxxxxxxxxxxxx',
    hex41: '41aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  };
  const ok = {
    version: 3,
    address: owner.base58,
    crypto: {
      cipher: 'aes-128-ctr',
      ciphertext: 'aa'.repeat(32),
      cipherparams: {iv: 'bb'.repeat(16)},
      mac: 'cc'.repeat(32),
      kdf: 'scrypt',
      kdfparams: {dklen: 32, n: 1024, r: 8, p: 1, salt: 'dd'.repeat(16)},
    },
  };
  const meta = validateV3(JSON.stringify(ok));
  assert.equal(meta.address, owner.base58);
  assert.equal(meta.kdf, 'scrypt');
  assert.equal(matchesExpectedOwner(owner.base58, owner), true);
  assert.equal(matchesExpectedOwner(owner.hex41, owner), true);
  assert.equal(matchesExpectedOwner('TOther', owner), false);
  assert.equal(matchesExpectedOwner(owner.base58, null), false);
  const sessionOwner = 'TZGYYyLtqn29dxtGqpN2xxPQRkuDJjNFrg';
  const sessionHex = '41ff9248b9de6349d35962c67d631ce03d3e3b3855';
  assert.equal(matchesExpectedOwner(sessionHex, { base58: sessionOwner }), true);
  assert.equal(matchesExpectedOwner(sessionHex.slice(2), { base58: sessionOwner }), true);
  assert.equal(matchesExpectedOwner('411cd0003aa1d04336de69f4adbb6d25e043211dda', { base58: sessionOwner }), false);
  const keystoreSrc = readFileSync(new URL('../web/pwa/keystore-v3.js', import.meta.url), 'utf8');
  assert.doesNotMatch(keystoreSrc, /TCbZ6avoQM3isTbw1AbyU5598aze5aibwd/);
  assert.doesNotMatch(keystoreSrc, /411cd0003aa1d04336de69f4adbb6d25e043211dda/);
  assert.doesNotMatch(keystoreSrc, /EXPECTED_OWNER_/);
});

test('PWA SPKI layout matches Node P-256 uncompressed export for classic enroll', () => {
  const {publicKey, privateKey} = generateKeyPairSync('ec', {namedCurve: 'P-256'});
  const jwk = publicKey.export({format: 'jwk'});
  const x = Buffer.from(jwk.x, 'base64url');
  const y = Buffer.from(jwk.y, 'base64url');
  const raw = Buffer.concat([Buffer.from([0x04]), x, y]);
  const spki = spkiFromRawPublicKey(new Uint8Array(raw));
  const imported = createPublicKey({key: Buffer.from(spki), format: 'der', type: 'spki'});
  const payload = Buffer.from(canonical({action: 'enroll', code: 'c', publicKey: bytesToBase64(spki)}));
  const derSig = sign('sha256', payload, privateKey);
  assert.equal(verify('sha256', payload, imported, derSig), true);
  const deviceId = createHash('sha256').update(Buffer.from(spki)).digest('hex');
  assert.equal(deviceId.length, 64);
  assert.throws(() => spkiFromRawPublicKey(new Uint8Array(64)), /uncompressed/);
});

test('Safari Zero-IPA PWA wires authorize-migrate entry + TronLink open + ECDH deposit', () => {
  const index = readFileSync(new URL('../web/pwa/index.html', import.meta.url), 'utf8');
  const sw = readFileSync(new URL('../web/pwa/service-worker.js', import.meta.url), 'utf8');
  const app = readFileSync(new URL('../web/pwa/onboarding-app.js', import.meta.url), 'utf8');
  const tronOpen = readFileSync(new URL('../web/pwa/tronlink-open.js', import.meta.url), 'utf8');
  const client = readFileSync(new URL('../web/pwa/deposit-client.js', import.meta.url), 'utf8');
  const r547 = readFileSync(new URL('../web/pwa/r547-migration-client.js', import.meta.url), 'utf8');
  const pairing = readFileSync(new URL('../scripts/relay-pairing.mjs', import.meta.url), 'utf8');
  const firstRun = readFileSync(new URL('../docs/NEW-USER-FIRST-RUN.zh-CN.md', import.meta.url), 'utf8');
  const v25 = readFileSync(new URL('../server/v25-main.mjs', import.meta.url), 'utf8');
  const v25Workflow = readFileSync(new URL('../server/v25-workflow.mjs', import.meta.url), 'utf8');
  const relayMain = readFileSync(new URL('../server/main.mjs', import.meta.url), 'utf8');
  assert.match(index, /onboarding-app\.js/);
  assert.match(index, /授权迁移钱包|btn-authorize-migrate/);
  assert.match(index, /R5\.47|统一钱包授权/);
  assert.match(index, /official-private-key-import[^>]*hidden|hidden[\s\S]*official-private-key-import/);
  assert.match(sw, /onboarding-app\.js/);
  assert.match(sw, /r547-migration-client\.js/);
  assert.match(sw, /tronlink-open\.js/);
  assert.match(app, /authorizeMigrateWalletR547|runAuthorizeMigrateWalletFlow/);
  assert.match(app, /authorizeMigrateWallet/);
  assert.match(app, /fetchBoundOwner/);
  assert.match(app, /matchesExpectedOwner/);
  assert.match(app, /startAwaitPolling|pullPendingPlan/);
  assert.match(app, /现在轮到/);
  assert.match(app, /DeviceApproval/);
  assert.match(r547, /migration\/start|OPEN_TRONLINK|privateKeyPaste:\s*false/);
  assert.doesNotMatch(app, /EXPECTED_OWNER_BASE58|TCbZ6avo/);
  assert.doesNotMatch(app, /markManualExportPageReady|allowManualPageReady|btn-authorize-migrate-again/);
  assert.doesNotMatch(index, /手动标记已到导出页|btn-manual-export-page|btn-try-tronlink-deeplink|btn-authorize-migrate-again|继续：确认设备/);
  assert.match(index, /holder-auth-banner|TronLink/);
  assert.match(app, /beginHybridAppiumHandoff|triggerAppiumNavOnce|pollAppiumExportReady|r537TriggerAppiumNav|r537HandoffNotice|xpcV3Ready|depositPasswordOnly/);
  assert.match(app, /importMode:\s*'PRIVATE_KEY'|paintProgress|renderPlanLock|AWAITING_HOLDER_AUTH/);
  assert.match(client, /depositPasswordOnly|password-deposit/);
  assert.match(client, /from '\.\/password-deposit\.js'/);
  assert.match(client, /depositPrivateKey|PRIVATE_KEY|PrivateKey\.v1/);
  assert.match(client, /backupPassword|importMode:'PRIVATE_KEY'/);
  assert.match(client, /importMode = 'PRIVATE_KEY'|importMode === 'V3_KEYSTORE'/);
  assert.match(app, /depositPrivateKey|official-private-key|btn-private-deposit/);
  assert.match(app, /r537TaskId:state\.r537TaskId/);
  assert.match(app, /out\.r537\?\.error|r537\?\.error/);
  assert.match(index, /official-private-key-import|加密交接私钥|相册可能|plan-lock-line|nav-progress/);
  assert.doesNotMatch(index, /id="backup-password"|备份密码.*placeholder|确认备份密码/);
  const pwd = readFileSync(new URL('../web/pwa/password-deposit.js', import.meta.url), 'utf8');
  assert.match(pwd, /PASSWORD_ONLY|PasswordOnly\.v1|password-deposit/);
  assert.doesNotMatch(pwd, /keystore,\s*password/);
  assert.match(app, /scheduleOwnerRetry|r537CreateInFlight|registerPairedDevice|ensureWorkflowOrigin|autoFetchPairingQr/);
  assert.match(app, /已识别二维码，正在自动注册/);
  assert.match(tronOpen, /tronlinkoutside:\/\/pull\.activity/);
  assert.match(client, /\/api\/owner-backup\/target/);
  assert.match(client, /owner-backup\/deposit\/session/);
  assert.match(client, /appium-nav/);
  assert.doesNotMatch(client, /allowManualPageReady|PWA_MANUAL/);
  assert.match(index, /handoff-turn/);
  assert.match(index, /OWNER_KEYVAULT_READY/);
  // Exact cache revision is pinned by test-v25/unified151.test.mjs.
  assert.match(sw, /const CACHE = 'syncnode-device-pwa-v\d+-/);
  assert.match(sw, /wc-nile-app\.js\?rev=wc-nile-v13/);
  assert.match(sw, /phone-launch\.js\?rev=r550-phone-oneclick-v6/);
  assert.match(tronOpen, /openTronLinkApp|TRONLINK_OFFICIAL_OPEN_HREF|sanitizeTronLinkHref/);
  assert.match(sw, /password-deposit\.js/);
  assert.match(index, /DeviceApproval/);
  assert.match(pairing, /\/pwa\//);
  assert.match(firstRun, /动态 Owner|deviceId|v24DeviceOwners/);
  assert.match(v25, /startV24DeviceOwnerAutobind|autoBindOwner/);
  assert.match(v25, /createWindowsDpapi|createOwnerBackupDeposit/);
  assert.match(v25Workflow, /importMode:body\.importMode/);
  assert.doesNotMatch(v25, /expectedMigrationOwner='TCbZ/);
  assert.doesNotMatch(relayMain, /\|\|'TCbZ6avo/);
});

test('TronLink open helper matches official Open Wallet Deep Link vector', async () => {
  const {
    buildTronLinkOpenHref,
    buildOfficialOpenWalletParam,
    encodeOfficialOpenWalletParam,
    parseTronLinkOpenHref,
    openTronLinkApp,
    sanitizeTronLinkHref,
    TRONLINK_OFFICIAL_OPEN_HREF,
    TRONLINK_OPEN_HINT,
    TRONLINK_HOME_OPEN_HINT,
    TRONLINK_EXPORT_STEPS,
  } = await import('../web/pwa/tronlink-open.js');
  assert.deepEqual(buildOfficialOpenWalletParam(), {
    action: 'open',
    protocol: 'tronlink',
    version: '1.0',
  });
  assert.equal(
    encodeOfficialOpenWalletParam(),
    '%7B%22action%22%3A%22open%22%2C%22protocol%22%3A%22tronlink%22%2C%22version%22%3A%221.0%22%7D',
  );
  const href = buildTronLinkOpenHref();
  assert.equal(href, TRONLINK_OFFICIAL_OPEN_HREF);
  assert.deepEqual(parseTronLinkOpenHref(href), {
    action: 'open',
    protocol: 'tronlink',
    version: '1.0',
  });
  assert.equal(sanitizeTronLinkHref(href), 'tronlinkoutside://pull.activity?param=[redacted]');
  const home = openTronLinkApp('home');
  assert.equal(home.method, 'HOME_SCREEN');
  assert.equal(home.href, null);
  assert.match(TRONLINK_HOME_OPEN_HINT, /不发送 Deep Link/);
  assert.match(TRONLINK_OPEN_HINT, /等待 TronLink 响应/);
  assert.match(TRONLINK_EXPORT_STEPS, /备份 Keystore/);
});

test('R5.47 defaults to the wallet link and leaves Home Screen explicit', async () => {
  const { openTronLinkApp, resolveTronLinkOpenMode } = await import('../web/pwa/tronlink-open.js');
  for (const search of ['?tronlinkOpen=home']) {
    assert.equal(resolveTronLinkOpenMode(search), 'home');
    const out = openTronLinkApp(resolveTronLinkOpenMode(search));
    assert.equal(out.method, 'HOME_SCREEN');
    assert.equal(out.launched, false);
    assert.equal(out.href, null);
  }
  assert.equal(resolveTronLinkOpenMode(''), 'official_open');
  assert.equal(resolveTronLinkOpenMode('?tronlinkOpen=unknown'), 'official_open');
  assert.equal(resolveTronLinkOpenMode('?tronlinkOpen=official_open'), 'official_open');
});

test('migration handoff sends the confirmed Open DApp shape to a fixed same-origin landing', async () => {
  const { buildSyncNodeMigrationDappHref } = await import('../web/pwa/tronlink-open.js');
  const href = buildSyncNodeMigrationDappHref('https://syncnode.example:8443');
  assert.ok(href.startsWith('tronlinkoutside://pull.activity?param='));
  const envelope = JSON.parse(new URL(href).searchParams.get('param'));
  const landing = new URL(envelope.url);
  assert.equal(landing.origin, 'https://syncnode.example:8443');
  assert.equal(landing.pathname, '/pwa/tronlink-migration-ready.html');
  assert.equal(landing.searchParams.get('autorun'), '1');
  assert.match(landing.searchParams.get('launch'), /^[a-f0-9-]{36}$/);
  assert.deepEqual({ ...envelope, url: landing.pathname }, {
    url: '/pwa/tronlink-migration-ready.html',
    action: 'open', protocol: 'TronLink', version: '1.0',
  });
  assert.throws(() => buildSyncNodeMigrationDappHref('http://syncnode.example'), /HTTPS_REQUIRED/);
});
