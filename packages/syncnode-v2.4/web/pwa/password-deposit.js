/**
 * Hybrid Clipboard — password-only ECDH (PWA ↔ Windows).
 * V3 must already be stashed on Windows (XPC ingest). Does not re-upload keystore.
 * Uses Deposit session crypto with distinct HKDF info (PasswordOnly.v1).
 */
import {
  base64UrlToBytes,
  bytesToBase64,
  bytesToBase64Url,
  canonical,
  sha256Hex,
} from './canonical.js';
import { loadOrCreateDeviceKey, signBytes, spkiFromRawPublicKey } from './device-p256.js';
import { relayNow, syncRelayClock } from './relay-clock.js';

export const PASSWORD_ONLY_TRANSPORT_INFO = 'SyncNode.V25.OwnerBackup.PasswordOnly.v1';
export const PASSWORD_DEPOSIT_ACTION = '/api/r537/migration/password-deposit';

async function signedEnvelope(device, body) {
  const payload = new TextEncoder().encode(canonical(body));
  return {
    deviceId: device.deviceId,
    payload: bytesToBase64(payload),
    signature: await signBytes(device.privateKey, payload),
  };
}

async function openDepositSession(workflowOrigin) {
  if (typeof workflowOrigin !== 'string' || !workflowOrigin.startsWith('https://')) {
    throw Error('需要有效的 workflowOrigin');
  }
  await syncRelayClock();
  const device = await loadOrCreateDeviceKey();
  const base = workflowOrigin.replace(/\/$/, '');
  const sessionBody = {
    deviceId: device.deviceId,
    action: '/api/owner-backup/deposit/session',
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
  };
  const sessionResp = await fetch(base + '/api/owner-backup/deposit/session', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(await signedEnvelope(device, sessionBody)),
  });
  const sessionJson = await sessionResp.json();
  if (!sessionResp.ok) throw Error(sessionJson.detail || sessionJson.error || 'Deposit Session 失败');
  const session = sessionJson.session;
  if (!session?.id || !session.serverPublicKey || !session.nonce || !session.recipientFingerprint) {
    throw Error('Deposit Session 响应不完整');
  }
  const fp = await sha256Hex(canonical(session.serverPublicKey));
  if (fp !== session.recipientFingerprint) throw Error('服务端公钥指纹不匹配');
  return { device, base, session };
}

/** Encrypt password-only payload (no keystore). */
export async function encryptPasswordOnly(session, { password, taskId, backupHash }) {
  if (typeof password !== 'string' || !password) throw Error('请输入 Keystore 密码');
  if (typeof taskId !== 'string' || !taskId) throw Error('缺少 taskId');
  if (typeof backupHash !== 'string' || !/^[0-9a-f]{64}$/i.test(backupHash)) {
    throw Error('缺少 backupHash');
  }
  const serverSpki = base64UrlToBytes(session.serverPublicKey);
  const serverKey = await crypto.subtle.importKey('spki', serverSpki, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, local.privateKey, 256);
  const salt = base64UrlToBytes(session.nonce);
  const hkdfKey = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode(PASSWORD_ONLY_TRANSPORT_INFO) },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const plain = new TextEncoder().encode(JSON.stringify({
    type: 'PASSWORD_ONLY',
    password,
    taskId,
    backupHash: backupHash.toLowerCase(),
  }));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(canonical(session));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, plain));
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const pubSpki = spkiFromRawPublicKey(rawPub);
  return {
    publicKey: bytesToBase64Url(pubSpki),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(sealed),
  };
}

/**
 * Submit password-only deposit. Does not send V3 keystore.
 */
export async function depositPasswordOnly({ workflowOrigin, password, backupHash, r537TaskId }) {
  if (typeof r537TaskId !== 'string' || !r537TaskId) throw Error('缺少 R5.37 taskId');
  if (typeof backupHash !== 'string' || !/^[0-9a-f]{64}$/i.test(backupHash)) {
    throw Error('缺少 backupHash（请先 GET handoff-notice）');
  }
  const { device, base, session } = await openDepositSession(workflowOrigin);
  const upload = await encryptPasswordOnly(session, {
    password,
    taskId: r537TaskId,
    backupHash: backupHash.toLowerCase(),
  });
  await syncRelayClock();
  const commitBody = {
    deviceId: device.deviceId,
    action: PASSWORD_DEPOSIT_ACTION,
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
    depositId: session.id,
    backupHash: backupHash.toLowerCase(),
    taskId: r537TaskId,
    upload,
  };
  const resp = await fetch(
    base + `/api/r537/migration/${encodeURIComponent(r537TaskId)}/password-deposit`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(await signedEnvelope(device, commitBody)),
    },
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) throw Error(json.detail || json.error || json.code || 'password-deposit 失败');
  return json;
}
