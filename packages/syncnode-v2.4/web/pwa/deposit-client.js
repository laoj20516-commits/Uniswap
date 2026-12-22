import {
  base64UrlToBytes,
  bytesToBase64,
  bytesToBase64Url,
  canonical,
  sha256Hex,
} from './canonical.js';
import { loadOrCreateDeviceKey, signBytes, spkiFromRawPublicKey } from './device-p256.js';
import { relayNow, syncRelayClock } from './relay-clock.js';

const DEPOSIT_INFO = 'SyncNode.V25.OwnerBackup.Deposit.v1';

async function signedEnvelope(device, body) {
  const payload = new TextEncoder().encode(canonical(body));
  return {
    deviceId: device.deviceId,
    payload: bytesToBase64(payload),
    signature: await signBytes(device.privateKey, payload),
  };
}

/** Ensure envelope timestamps match relay (±60s). Call before /device/approval/* . */
export async function ensureRelayClockSynced() {
  return syncRelayClock();
}

export async function enrollWithPairingCode(code) {
  const device = await loadOrCreateDeviceKey();
  const body = {
    action: 'enroll',
    code,
    publicKey: device.publicKeySpkiBase64,
  };
  const payload = new TextEncoder().encode(canonical(body));
  const signature = await signBytes(device.privateKey, payload);
  const response = await fetch('/enroll', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      code,
      publicKey: device.publicKeySpkiBase64,
      payload: bytesToBase64(payload),
      signature,
    }),
  });
  const data = await response.json();
  // Same Safari device key already in V2.4 ledger — not a failure for R5.36 #2; reuse and continue Deposit.
  if (response.status === 409 && data.error === 'device already enrolled') {
    const deviceId = typeof data.deviceId === 'string' && data.deviceId.length === 64 ? data.deviceId : device.deviceId;
    if (deviceId !== device.deviceId) {
      throw Error('设备身份不匹配（请硬刷新 PWA 后重试配对）');
    }
    return { ...device, deviceId, alreadyEnrolled: true };
  }
  if (!response.ok) throw Error(data.error || '设备注册被拒绝');
  if (data.deviceId !== device.deviceId) throw Error('设备身份不匹配');
  return device;
}

/** Device-authenticated Owner for the current Safari session (no client-side hardcoded address). */
export async function fetchBoundOwner(workflowOrigin) {
  if (typeof workflowOrigin !== 'string' || !workflowOrigin.startsWith('https://')) {
    throw Error('需要有效的 workflowOrigin');
  }
  const device = await loadOrCreateDeviceKey();
  const base = workflowOrigin.replace(/\/$/, '');
  await syncRelayClock();
  const body = {
    deviceId: device.deviceId,
    action: '/api/owner-backup/target',
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
  };
  const response = await fetch(base + '/api/owner-backup/target', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(await signedEnvelope(device, body)),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.detail || data.error || '无法获取绑定 Owner');
  if (typeof data.ownerBase58 !== 'string' || typeof data.ownerHex41 !== 'string') {
    throw Error('Owner 配置不完整');
  }
  return { base58: data.ownerBase58, hex41: data.ownerHex41, pinned: data.ownerPinned === true };
}

/** Create R5.37 migration task (device + dynamic Owner). Locks plan on Windows (one confirmation). */
export async function createR537Migration({
  workflowOrigin,
  deviceId,
  ownerBase58,
  ownerHex41,
  importMode = 'PRIVATE_KEY',
}) {
  if (typeof workflowOrigin !== 'string' || !workflowOrigin.startsWith('https://')) {
    throw Error('需要有效的 workflowOrigin');
  }
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + '/api/r537/migration', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      deviceId,
      ownerBase58,
      ownerHex41,
      importMode: importMode === 'V3_KEYSTORE' ? 'V3_KEYSTORE' : 'PRIVATE_KEY',
      clipboardTransport: 'PWA_CLIPBOARD',
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'R5.37 migration create failed');
  return data;
}

export async function r537GetMigration(workflowOrigin, taskId) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}`, {
    headers: { accept: 'application/json' },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'migration get failed');
  return data;
}

/** Hybrid clipboard: password-only UI when Mac XPC already delivered V3. */
export async function r537HandoffNotice(workflowOrigin, taskId) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}/handoff-notice`, {
    headers: { accept: 'application/json' },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'handoff-notice failed');
  return data;
}

/** Trigger Windows/Mac Appium NAV_ONLY (may 503 until host attaches driver). */
export async function r537TriggerAppiumNav(workflowOrigin, taskId) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}/appium-nav`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}',
  });
  const data = await response.json().catch(() => ({}));
  return {
    ok: response.ok,
    status: response.status,
    code: data.code || null,
    data,
  };
}

export async function r537ExportConfirmed(workflowOrigin, taskId) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}/export-confirmed`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'export-confirmed failed');
  return data;
}

export async function r537IngestV3(workflowOrigin, taskId, keystore) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}/ingest-v3`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ keystore }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'ingest-v3 failed');
  return data;
}

export async function r537SyncVault(workflowOrigin, taskId) {
  const base = workflowOrigin.replace(/\/$/, '');
  const response = await fetch(base + `/api/r537/migration/${encodeURIComponent(taskId)}/sync-vault`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: '{}',
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Error(data.error || 'sync-vault failed');
  return data;
}

async function openDepositSession(workflowOrigin, accountToken = null) {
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
  const sessionResp = await fetch(base + (accountToken ? '/api/account-vault/handoff/session' : '/api/owner-backup/deposit/session'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(accountToken ? { authorization: 'Bearer '+accountToken } : {}) },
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

async function commitDepositUpload({ device, base, session, backupHash, upload, r537TaskId = null, importMode = null, accountToken = null }) {
  await syncRelayClock();
  const commitBody = {
    deviceId: device.deviceId,
    action: '/api/owner-backup/deposit/commit',
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
    depositId: session.id,
    backupHash,
    upload,
    ...(importMode ? { importMode } : {}),
  };
  // r537TaskId is outside the device-signed envelope (onlyKeys allowlist unchanged).
  const commitResp = await fetch(base + (accountToken ? '/api/account-vault/handoff/commit' : '/api/owner-backup/deposit/commit'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(accountToken ? { authorization: 'Bearer '+accountToken } : {}) },
    body: JSON.stringify({
      ...(await signedEnvelope(device, commitBody)),
      ...(typeof r537TaskId === 'string' && r537TaskId ? { r537TaskId } : {}),
    }),
  });
  const commitJson = await commitResp.json();
  if (!commitResp.ok) throw Error(commitJson.detail || commitJson.error || 'Deposit Commit 失败');
  return commitJson;
}

export async function depositKeystore({ workflowOrigin, keystore, password, backupHash, r537TaskId = null, accountToken = null }) {
  const { device, base, session } = await openDepositSession(workflowOrigin, accountToken);
  const upload = await encryptDeposit(session, keystore, password);
  return commitDepositUpload({ device, base, session, backupHash, upload, r537TaskId, accountToken });
}

/** Hybrid password-only — see password-deposit.js (independent ECDH; does not re-upload V3). */
export { depositPasswordOnly, encryptPasswordOnly, PASSWORD_DEPOSIT_ACTION } from './password-deposit.js';

/**
 * Official private-key paste → ECDH PrivateKey.v1 (auto 256-bit backupPassword) → Windows Deposit.
 * Windows verifies deriveAddress(P)==bound Owner, writes V3+DPAPI dual files, may kick InitializeOnly.
 * @param {{workflowOrigin:string,privateKeyHex:string,ownerHex41:string,r537TaskId?:string|null}} args
 */
export async function depositPrivateKey({workflowOrigin,privateKeyHex,ownerHex41,r537TaskId=null}) {
  if(typeof privateKeyHex!=='string'||!/^[0-9a-f]{64}$/.test(privateKeyHex))throw Error('私钥格式无效');
  const {device,base,session}=await openDepositSession(workflowOrigin);
  if(session.ownerAddress!==ownerHex41)throw Error('接收钱包与当前授权目标不一致');
  const bytes=Uint8Array.from(privateKeyHex.match(/../g),b=>parseInt(b,16));
  let backupHash;
  try{backupHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');}finally{bytes.fill(0);}
  const random=crypto.getRandomValues(new Uint8Array(32));
  let backupPassword;
  let upload;
  try {
    backupPassword=bytesToBase64Url(random);
    upload=await encryptDeposit(session,null,null,{type:'PRIVATE_KEY',privateKeyHex,backupPassword});
  } finally { random.fill(0);backupPassword=''; }
  return commitDepositUpload({
    device,base,session,backupHash,upload,
    importMode:'PRIVATE_KEY',
    r537TaskId:typeof r537TaskId==='string'&&r537TaskId?r537TaskId:null,
  });
}

async function encryptDeposit(session, keystore, password, privateMaterial = null) {
  const serverSpki = base64UrlToBytes(session.serverPublicKey);
  const serverKey = await crypto.subtle.importKey('spki', serverSpki, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: serverKey }, local.privateKey, 256);
  const salt = base64UrlToBytes(session.nonce);
  const hkdfKey = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt, info: new TextEncoder().encode(privateMaterial ? 'SyncNode.V25.OwnerBackup.PrivateKey.v1' : DEPOSIT_INFO) },
    hkdfKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  const plain = new TextEncoder().encode(JSON.stringify(privateMaterial || { keystore, password }));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = new TextEncoder().encode(canonical(session));
  let sealed;
  try { sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, plain)); }
  finally { plain.fill(0);new Uint8Array(bits).fill(0);if(privateMaterial){privateMaterial.privateKeyHex='';privateMaterial.backupPassword='';} }
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const pubSpki = spkiFromRawPublicKey(rawPub);
  return {
    publicKey: bytesToBase64Url(pubSpki),
    iv: bytesToBase64Url(iv),
    ciphertext: bytesToBase64Url(sealed),
  };
}

export async function pollApproval() {
  await syncRelayClock();
  const device = await loadOrCreateDeviceKey();
  const body = {
    deviceId: device.deviceId,
    action: '/device/approval/poll',
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
  };
  const response = await fetch('/device/approval/poll', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(await signedEnvelope(device, body)),
  });
  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.error || '拉取批准计划失败');
    if (/clock skew/i.test(String(data.error || ''))) err.code = 'RELAY_CLOCK_SKEW';
    throw err;
  }
  return data.approval || null;
}

export async function approvePlan(approvalRow) {
  await syncRelayClock();
  const device = await loadOrCreateDeviceKey();
  const approval = {
    deviceId: device.deviceId,
    ownerAddress: approvalRow.ownerAddress,
    workflowId: approvalRow.workflowId,
    planHash: approvalRow.planHash,
    nonce: approvalRow.nonce,
    expiresAt: approvalRow.expiresAt,
  };
  // Server gate.verify expects domain SyncNode.V25.DeviceApproval in signed material for P-256 path.
  const toSign = {
    domain: 'SyncNode.V25.DeviceApproval',
    ...approval,
  };
  const sigBytes = new TextEncoder().encode(canonical(toSign));
  approval.signature = await signBytes(device.privateKey, sigBytes);
  const body = {
    deviceId: device.deviceId,
    action: '/device/approval/result',
    nonce: crypto.randomUUID(),
    timestamp: relayNow(),
    approvalId: approvalRow.id,
    approval,
  };
  const response = await fetch('/device/approval/result', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(await signedEnvelope(device, body)),
  });
  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data.detail || data.error || data.code || '批准失败');
    if (/clock skew/i.test(String(data.error || data.detail || ''))) err.code = 'RELAY_CLOCK_SKEW';
    throw err;
  }
  return data;
}
