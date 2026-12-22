import { base64ToBytes, bytesToBase64, sha256Hex } from './canonical.js';

const DB = 'SyncNode.DeviceP256.v1';
const STORE = 'keys';
const KEY_ID = 'paired-signing-key';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || Error('IndexedDB unavailable'));
  });
}

async function idbGet() {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(KEY_ID);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

async function idbPut(value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, KEY_ID);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** SPKI DER for P-256 uncompressed point (same layout as iOS DeviceIdentity.spki). */
export function spkiFromRawPublicKey(raw) {
  if (!(raw instanceof Uint8Array) || raw.length !== 65 || raw[0] !== 0x04) {
    throw Error('P-256 uncompressed public key required');
  }
  const header = Uint8Array.from([
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
  ]);
  const out = new Uint8Array(header.length + raw.length);
  out.set(header);
  out.set(raw, header.length);
  return out;
}

export async function loadOrCreateDeviceKey() {
  const existing = await idbGet();
  if (existing?.privateKey && typeof existing.publicKeySpkiBase64 === 'string') {
    // Always derive deviceId from SPKI (same as V2.4 enroll). Stale IndexedDB deviceId breaks Owner binding.
    const spki = base64ToBytes(existing.publicKeySpkiBase64);
    const deviceId = await sha256Hex(spki);
    if (existing.deviceId !== deviceId) {
      await idbPut({ privateKey: existing.privateKey, publicKeySpkiBase64: existing.publicKeySpkiBase64, deviceId });
    }
    return {
      privateKey: existing.privateKey,
      publicKeySpkiBase64: existing.publicKeySpkiBase64,
      deviceId,
    };
  }
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const spki = spkiFromRawPublicKey(raw);
  const publicKeySpkiBase64 = bytesToBase64(spki);
  const deviceId = await sha256Hex(spki);
  await idbPut({ privateKey: pair.privateKey, publicKeySpkiBase64, deviceId });
  return { privateKey: pair.privateKey, publicKeySpkiBase64, deviceId };
}

export async function signBytes(privateKey, data) {
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, data));
  // WebCrypto returns raw r||s (64 bytes). Relay expects DER ECDSA.
  return bytesToBase64(rawEcdsaToDer(sig));
}

function rawEcdsaToDer(raw) {
  if (raw.length !== 64) throw Error('Unexpected ECDSA signature length');
  const r = trimInt(raw.subarray(0, 32));
  const s = trimInt(raw.subarray(32, 64));
  const len = 2 + r.length + 2 + s.length;
  const out = new Uint8Array(2 + len);
  out[0] = 0x30;
  out[1] = len;
  out[2] = 0x02;
  out[3] = r.length;
  out.set(r, 4);
  out[4 + r.length] = 0x02;
  out[5 + r.length] = s.length;
  out.set(s, 6 + r.length);
  return out;
}

function trimInt(bytes) {
  let i = 0;
  while (i < bytes.length - 1 && bytes[i] === 0) i += 1;
  let slice = bytes.subarray(i);
  if (slice[0] & 0x80) {
    const padded = new Uint8Array(slice.length + 1);
    padded.set(slice, 1);
    slice = padded;
  }
  return slice;
}
