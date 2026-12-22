import { choosePairingImage } from './pairing-airdrop.js';
import { fetchPairingImage } from './pairing-image.js';
import { createPairingImport } from './pairing-modes.js';
import { decodeQrImage } from './qr-decoder.js';
import { scanQr } from './qr-scanner.js';
import { assertDevicePasskey, assertRegistrationOptions, createDevicePasskey, webAuthnErrorText } from './webauthn.js';

function reloadUpdatedPage() {
  if (scanned || prepared || sessionStorage.getItem('syncnode-sw-reloaded')) return;
  sessionStorage.setItem('syncnode-sw-reloaded', '1');
  location.reload();
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/pwa/service-worker.js', { scope: '/pwa/' }).then(registration => {
    if (registration.waiting) registration.waiting.postMessage({ type: 'skip-waiting' });
    registration.addEventListener('updatefound', () => {
      registration.installing?.addEventListener('statechange', () => {
        if (registration.waiting) reloadUpdatedPage();
      });
    });
  });
  navigator.serviceWorker.addEventListener('controllerchange', reloadUpdatedPage);
}

const status = document.querySelector('#status');
const originLine = document.querySelector('#origin');
const video = document.querySelector('#camera');
const challengeLifetimeMs = 4 * 60 * 1000;
let scanned = null;
let prepared = null;
let preparing = false;
let challengeBlocked = false;
let approvalReady = null;
let session = sessionStorage.getItem('syncnode-device-session');
let scanning = false;
const pairingImport = createPairingImport();
const savedDeviceId = sessionStorage.getItem('syncnode-device-id');
if (session && savedDeviceId) show('Paired: ' + savedDeviceId);
else if (session) show('这台设备已有注册会话，可以批准当前计划。');

function show(text) { status.textContent = text; }

async function post(route, body, bearer) {
  const response = await fetch(route, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(bearer ? { authorization: 'Bearer ' + bearer } : {}) },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '注册请求被拒绝');
  return data;
}

async function prepareRegistration(code) {
  if (preparing) return;
  preparing = true;
  show('正在获取注册挑战');
  try {
    const options = await post('/enroll/webauthn/options', { code });
    assertRegistrationOptions(options, location);
    prepared = { code, options, at: Date.now(), attestation: null };
    show('注册挑战已就绪。请点击「使用系统用户验证注册」，系统会立即要求验证。');
  } catch (error) {
    prepared = null;
    challengeBlocked = /expired or consumed|已使用|已过期/.test(error.message || '');
    show(webAuthnErrorText(error));
  } finally {
    preparing = false;
  }
}

setInterval(() => {
  if (!scanned || preparing || challengeBlocked || prepared?.attestation) return;
  if (!prepared || Date.now() - prepared.at > challengeLifetimeMs - 30000) prepareRegistration(scanned.code);
}, 15000);

function finishEnrollment(enrolled) {
  session = enrolled.session;
  sessionStorage.setItem('syncnode-device-session', session);
  sessionStorage.setItem('syncnode-device-id', enrolled.deviceId);
  scanned = null;
  prepared = null;
  show('Paired: ' + enrolled.deviceId);
}

function usePairingText(text) {
  const accepted = pairingImport.accept(text, location.origin);
  if (!accepted.stop) return false;
  if (!accepted.pairing) {
    show(accepted.error.message);
    return true;
  }
  scanned = accepted.pairing;
  prepared = null;
  challengeBlocked = false;
  originLine.textContent = scanned.origin;
  prepareRegistration(scanned.code);
  return true;
}

document.querySelector('#fetch-image').addEventListener('click', async () => {
  if (pairingImport.state.status === 'acquiring') return;
  pairingImport.begin('image');
  show('正在获取电脑上的配对二维码');
  try {
    usePairingText(await decodeQrImage(await fetchPairingImage()));
  } catch (error) {
    pairingImport.reject(error.message);
    show(webAuthnErrorText(error));
  }
});

document.querySelector('#import-image').addEventListener('click', async () => {
  if (pairingImport.state.status === 'acquiring') return;
  pairingImport.begin('airdrop');
  try {
    usePairingText(await decodeQrImage(await choosePairingImage(document.querySelector('#pairing-file'))));
  } catch (error) {
    pairingImport.reject(error.message);
    show(error.message || '无法读取二维码图片');
  }
});

document.querySelector('#scan').addEventListener('click', async () => {
  if (scanning) return;
  scanning = true;
  pairingImport.begin('camera');
  try {
    show('正在打开摄像头');
    video.hidden = false;
    await scanQr(video, text => {
      const done = usePairingText(text);
      if (!done) return false;
      scanning = false;
      video.hidden = true;
      return true;
    });
  } catch (error) {
    scanning = false;
    video.hidden = true;
    pairingImport.reject(error.message);
    show(error?.name === 'NotAllowedError' ? '需要允许摄像头才能扫描二维码' : webAuthnErrorText(error));
  }
});

document.querySelector('#register').addEventListener('click', () => {
  if (!scanned) return show('请先扫描配对二维码');
  if (!prepared || prepared.code !== scanned.code || Date.now() - prepared.at > challengeLifetimeMs) {
    show('正在获取注册挑战。完成后请再点一次注册。');
    prepareRegistration(scanned.code);
    return;
  }
  const { code, options } = prepared;
  if (prepared.attestation) {
    post('/enroll', { code, webauthn: prepared.attestation }).then(finishEnrollment).catch(error => show(webAuthnErrorText(error)));
    return;
  }
  createDevicePasskey(options).then(webauthn => {
    prepared.attestation = webauthn;
    return post('/enroll', { code, webauthn });
  }).then(enrolled => {
    if (enrolled) finishEnrollment(enrolled);
  }).catch(error => {
    console.error('WebAuthn registration failed', { name: error.name, message: error.message });
    show(webAuthnErrorText(error));
  });
});

document.querySelector('#approve').addEventListener('click', () => {
  if (!session) return show('请先完成设备注册');
  if (!approvalReady) {
    show('正在获取批准挑战。完成后请再点一次。');
    post('/device/webauthn/poll', {}, session).then(pending => {
      if (!pending.approval || !pending.challenge) {
        approvalReady = null;
        show('没有待批准的计划');
        return;
      }
      if (pending.approval.workflowId !== 'device-approval-acceptance' || pending.approval.purpose !== 'DEVICE_APPROVAL_ACCEPTANCE') {
        approvalReady = null;
        show('授权计划不符，已停止。请不要继续确认。');
        return;
      }
      approvalReady = pending;
      show('批准挑战已就绪。授权用途仅为本轮 DeviceApproval。请再点一次，系统会立即要求验证。');
    }).catch(error => show(webAuthnErrorText(error)));
    return;
  }
  const pending = approvalReady;
  assertDevicePasskey(pending.challenge).then(webauthn => {
    const body = { approvalId: pending.approval.id, webauthn };
    return post('/device/webauthn/approval', body, session).then(result => ({ result, body }));
  }).then(({ result, body }) => {
    if (!result) return null;
    approvalReady = null;
    return post('/device/webauthn/approval', body, session).then(() => ({ result, replayRejected: false })).catch(() => ({ result, replayRejected: true }));
  }).then(outcome => {
    if (!outcome) return;
    show(outcome.replayRejected ? 'DeviceApproval accepted: ' + outcome.result.deviceId + '；首次 WebAuthn Assertion 通过；同一断言已被拒绝' : 'DeviceApproval accepted: ' + outcome.result.deviceId + '；首次 WebAuthn Assertion 通过；同一断言未被拒绝');
  }).catch(error => {
    if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') approvalReady = null;
    console.error('WebAuthn approval failed', { name: error.name, message: error.message });
    show(webAuthnErrorText(error));
  });
});
