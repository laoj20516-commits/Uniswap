import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertPairDepositOrigins,pairingQrText} from '../scripts/pairing-qr.mjs';

const relay = 'https://syncnode.tail99c1b6.ts.net:8443';
const workflow = 'https://syncnode.tail99c1b6.ts.net:8785';
const code = 'A'.repeat(43);

test('R5.33-A QR may share Funnel origin; path-split keeps pairing on V2.4 and deposit on V2.5', () => {
  assert.deepEqual(assertPairDepositOrigins(relay, workflow), {
    relayOrigin: relay, workflowOrigin: workflow, funnelSharedOrigin: false,
  });
  assert.deepEqual(assertPairDepositOrigins(relay, relay), {
    relayOrigin: relay, workflowOrigin: relay, funnelSharedOrigin: true,
  });
  const text = pairingQrText(relay, code, relay);
  assert.deepEqual(JSON.parse(text), { origin: relay, code, workflowOrigin: relay });
});

test('V2.5 mounts deposit; Safari PWA is Zero-IPA phone entry; Funnel defaults workflowOrigin to public relay URL', () => {
  const workflowApp = readFileSync(new URL('../server/v25-workflow.mjs', import.meta.url), 'utf8');
  const main = readFileSync(new URL('../server/v25-main.mjs', import.meta.url), 'utf8');
  const pairing = readFileSync(new URL('../scripts/relay-pairing.mjs', import.meta.url), 'utf8');
  const pwa = readFileSync(new URL('../web/pwa/deposit-client.js', import.meta.url), 'utf8');
  const onboard = readFileSync(new URL('../web/pwa/onboarding-app.js', import.meta.url), 'utf8');
  const index = readFileSync(new URL('../web/pwa/index.html', import.meta.url), 'utf8');
  const ios = readFileSync(new URL('../ios/Sources/WorkflowClient.swift', import.meta.url), 'utf8');
  assert.match(workflowApp, /\/api\/owner-backup\/deposit\/session/);
  assert.match(workflowApp, /\/api\/owner-backup\/deposit\/commit/);
  assert.match(main, /createOwnerBackupDeposit/);
  assert.match(main, /v24DeviceOwners/);
  assert.match(pairing, /assertPairDepositOrigins/);
  assert.match(pairing, /workflowOrigin=values\['workflow-origin'\]\|\|publicOrigin/);
  assert.match(pairing, /NEW-USER-FIRST-RUN/);
  assert.match(pairing, /\/pwa\//);
  assert.match(pairing, /Zero IPA/);
  assert.match(pwa, /owner-backup\/target/);
  assert.match(pwa, /owner-backup\/deposit\/session/);
  assert.match(pwa, /owner-backup\/deposit\/commit/);
  assert.match(pwa, /depositPrivateKey|importMode:'PRIVATE_KEY'|PrivateKey\.v1/);
  assert.match(onboard, /depositKeystore|depositPrivateKey/);
  assert.match(onboard, /fetchBoundOwner/);
  assert.match(index, /onboarding-app\.js/);
  assert.match(index, /官方导出的私钥|加密交接私钥|OWNER_KEYVAULT_READY/);
  assert.match(main, /createWindowsDpapi/);
  assert.doesNotMatch(pwa, /TCbZ6avoQM3isTbw1AbyU5598aze5aibwd/);
  assert.doesNotMatch(onboard, /TCbZ6avoQM3isTbw1AbyU5598aze5aibwd/);
  // Native client remains optional对照; must still speak ECDH deposit + dynamic Owner.
  assert.match(ios, /owner-backup\/target/);
  assert.match(ios, /owner-backup\/deposit\/session/);
  assert.match(ios, /owner-backup\/deposit\/commit/);
  assert.doesNotMatch(pwa, /USB|usbmux|libimobiledevice/i);
});
