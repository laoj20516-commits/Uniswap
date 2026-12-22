/**
 * OpenMinis/iCTRL protocol v1 client (Node port of Scripts/ictrl_rpc.py).
 * Unauthenticated: GET /schema, /skill, /whoami.
 * Authenticated: POST /pair (X25519) → POST /rpc (HMAC-SHA256 envelope).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const reject = (code, message) => Object.assign(Error(message), { code });

const LABEL_MAC = Buffer.from('ictrl-v1|mac');
const LABEL_ENC_REQ = Buffer.from('ictrl-v1|enc-req');
const LABEL_ENC_RESP = Buffer.from('ictrl-v1|enc-resp');
const LABEL_PAIR = Buffer.from('ictrl-pair');
const LABEL_WRAP = Buffer.from('ictrl-wrap');

/** PKCS8 header for raw 32-byte X25519 private key */
const X25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b656e04220420', 'hex');
/** SPKI header for raw 32-byte X25519 public key */
const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

function hmacSha256(key, data) {
  return createHmac('sha256', key).update(data).digest();
}

function keystreamXor(key, nonce, data) {
  const out = Buffer.alloc(data.length);
  let counter = 0;
  let offset = 0;
  while (offset < data.length) {
    const block = hmacSha256(key, Buffer.concat([nonce, Buffer.from([
      (counter >>> 24) & 0xff,
      (counter >>> 16) & 0xff,
      (counter >>> 8) & 0xff,
      counter & 0xff,
    ])]));
    const n = Math.min(block.length, data.length - offset);
    for (let i = 0; i < n; i += 1) out[offset + i] = data[offset + i] ^ block[i];
    offset += n;
    counter += 1;
  }
  return out;
}

function x25519(scalar32, u32) {
  const priv = createPrivateKey({
    key: Buffer.concat([X25519_PKCS8_PREFIX, scalar32]),
    format: 'der',
    type: 'pkcs8',
  });
  if (u32.equals(Buffer.from([9, ...Buffer.alloc(31)]))) {
    // base point → public key
    return createPublicKey(priv).export({ type: 'spki', format: 'der' }).subarray(-32);
  }
  const pub = createPublicKey({
    key: Buffer.concat([X25519_SPKI_PREFIX, u32]),
    format: 'der',
    type: 'spki',
  });
  return diffieHellman({ privateKey: priv, publicKey: pub });
}

export function normalizeHost(baseUrlOrHost) {
  const raw = String(baseUrlOrHost || '').trim();
  if (!raw) throw reject('ICTRL_HOST_REQUIRED', 'OpenMinis host required (e.g. 192.168.1.20:8200)');
  if (/^https?:\/\//i.test(raw)) {
    const u = new URL(raw);
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    return `${u.hostname}:${port}`;
  }
  return raw.replace(/^\/\//, '');
}

function httpBase(host) {
  return `http://${normalizeHost(host)}`;
}

export function defaultTokenStorePath() {
  return process.env.SYNCNODE_ICTRL_TOKEN_STORE
    || path.join(os.homedir(), '.ictrl', 'token.json');
}

export function deviceStoreKey(deviceId) {
  return `device:${deviceId}`;
}

function isRecord(value) {
  return value && typeof value === 'object' && typeof value.key === 'string' && typeof value.tok === 'string';
}

export function loadToken(storePath, hostOrKey) {
  try {
    const all = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    const entry = all?.[hostOrKey];
    return isRecord(entry) ? entry : null;
  } catch {
    return null;
  }
}

export function saveToken(storePath, hostOrKey, record) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  let all = {};
  try {
    all = JSON.parse(fs.readFileSync(storePath, 'utf8'));
  } catch { /* empty */ }
  const next = {};
  for (const [k, v] of Object.entries(all)) {
    if (isRecord(v)) next[k] = v;
  }
  next[hostOrKey] = record;
  fs.writeFileSync(storePath, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
}

async function httpGetJson(url, fetchImpl, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { method: 'GET', signal: ctrl.signal, headers: { accept: 'application/json' } });
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    return { status: res.status, ok: res.ok, json, headers: res.headers };
  } finally {
    clearTimeout(timer);
  }
}

async function httpPostJson(url, body, fetchImpl, timeoutMs = 90000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text }; }
    return {
      status: res.status,
      ok: res.ok,
      json,
      deviceId: res.headers?.get?.('x-ictrl-device') || null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Unauthenticated readiness — official OpenMinis probe. */
export async function fetchSchema(host, { fetchImpl = globalThis.fetch, timeoutMs = 15000 } = {}) {
  const base = httpBase(host);
  const out = await httpGetJson(`${base}/schema`, fetchImpl, timeoutMs);
  if (!out.ok) {
    throw reject('ICTRL_SCHEMA_UNREACHABLE', `GET /schema failed (${out.status}) — start iCTRLUITests-Runner and enable Remote Access`);
  }
  return out.json;
}

export async function fetchWhoami(host, { fetchImpl = globalThis.fetch, timeoutMs = 5000 } = {}) {
  const base = httpBase(host);
  try {
    const out = await httpGetJson(`${base}/whoami`, fetchImpl, timeoutMs);
    if (!out.ok || !out.json?.device_id) return null;
    return out.json;
  } catch {
    return null;
  }
}

/**
 * Pair with device. Blocks until user taps Allow on the phone (up to timeoutMs).
 */
export async function pairOpenminis(host, {
  clientName = process.env.SYNCNODE_ICTRL_CLIENT_NAME || 'syncnode-r545',
  fetchImpl = globalThis.fetch,
  timeoutMs = 90000,
  storePath = defaultTokenStorePath(),
  deviceId = null,
} = {}) {
  const h = normalizeHost(host);
  const priv = randomBytes(32);
  const pub = x25519(priv, Buffer.concat([Buffer.from([9]), Buffer.alloc(31)]));
  const fingerprint = createHash('sha256').update(pub).digest('hex').slice(0, 8);

  const res = await httpPostJson(`${httpBase(h)}/pair`, {
    client_name: clientName,
    pub: pub.toString('base64'),
  }, fetchImpl, timeoutMs);

  if (res.status !== 200) {
    throw reject('ICTRL_PAIR_FAILED', `POST /pair failed (${res.status}): ${JSON.stringify(res.json)}`);
  }

  const devicePub = Buffer.from(res.json.pub, 'base64');
  const shared = x25519(priv, devicePub);
  const kWrap = hmacSha256(shared, Buffer.concat([LABEL_PAIR, pub, devicePub]));
  const pad = hmacSha256(kWrap, LABEL_WRAP);
  const tokenCt = Buffer.from(res.json.token_ct, 'hex');
  const key = Buffer.alloc(tokenCt.length);
  for (let i = 0; i < tokenCt.length; i += 1) key[i] = tokenCt[i] ^ pad[i];

  const record = {
    tok: createHash('sha256').update(key).digest().subarray(0, 4).toString('hex'),
    key: key.toString('hex'),
    client_name: clientName,
    expires: res.json.expires ?? null,
    fingerprint,
    pairedAt: new Date().toISOString(),
  };

  const who = deviceId || (await fetchWhoami(h, { fetchImpl }))?.device_id || null;
  const storeKey = who ? deviceStoreKey(who) : h;
  if (who) record.device_id = who;
  saveToken(storePath, storeKey, record);
  if (who && storeKey !== h) saveToken(storePath, h, record);

  return Object.freeze({
    ok: true,
    host: h,
    deviceId: who,
    fingerprint,
    storeKey,
    record,
  });
}

async function callWithRecord(host, record, method, params, fetchImpl, timeoutMs, rpcId) {
  const key = Buffer.from(record.key, 'hex');
  const tok = record.tok;
  const body = Buffer.from(JSON.stringify({
    jsonrpc: '2.0',
    method,
    params: params || {},
    id: rpcId,
  }));
  const nonce = randomBytes(16);
  const ts = Math.floor(Date.now() / 1000);
  const kEnc = hmacSha256(key, Buffer.concat([LABEL_ENC_REQ, nonce]));
  const kMac = hmacSha256(key, Buffer.concat([LABEL_MAC, nonce]));
  const ct = keystreamXor(kEnc, nonce, body);
  const tsBuf = Buffer.alloc(8);
  tsBuf.writeBigUInt64BE(BigInt(ts));
  const signed = Buffer.concat([Buffer.from('v1'), Buffer.from(tok, 'hex'), tsBuf, nonce, ct]);
  const tag = hmacSha256(kMac, signed);

  const res = await httpPostJson(`${httpBase(host)}/rpc`, {
    v: 1,
    tok,
    ts,
    nonce: nonce.toString('hex'),
    ct: ct.toString('base64'),
    tag: tag.toString('hex'),
  }, fetchImpl, timeoutMs);

  if (res.status !== 200) {
    return { status: res.status, json: res.json, deviceId: res.deviceId };
  }

  const respCt = Buffer.from(res.json.ct, 'base64');
  const expect = hmacSha256(kMac, Buffer.concat([Buffer.from('resp'), nonce, respCt]));
  const got = Buffer.from(res.json.tag, 'hex');
  if (expect.length !== got.length || !timingSafeEqual(expect, got)) {
    throw reject('ICTRL_RPC_MAC', 'response MAC mismatch — discarding');
  }
  const kEncResp = hmacSha256(key, Buffer.concat([LABEL_ENC_RESP, nonce]));
  const plain = keystreamXor(kEncResp, nonce, respCt);
  return { status: 200, json: JSON.parse(plain.toString('utf8')), deviceId: res.deviceId };
}

/**
 * Encrypted JSON-RPC call. Requires prior pair (token store) or explicit record.
 */
export async function rpcCall(host, method, params = {}, {
  fetchImpl = globalThis.fetch,
  timeoutMs = 60000,
  storePath = defaultTokenStorePath(),
  record = null,
  rpcId = 1,
  deviceId = null,
} = {}) {
  const h = normalizeHost(host);
  let rec = record;
  if (!rec) {
    const who = deviceId || (await fetchWhoami(h, { fetchImpl }))?.device_id;
    rec = (who && loadToken(storePath, deviceStoreKey(who)))
      || loadToken(storePath, h);
  }
  if (!rec) {
    throw reject('ICTRL_NOT_PAIRED', `no key for ${h} — run pair (approve on phone)`);
  }

  const out = await callWithRecord(h, rec, method, params, fetchImpl, timeoutMs, rpcId);
  if (out.status === 401) {
    throw reject('ICTRL_UNAUTHORIZED', '401 — re-pair required (approve on phone)');
  }
  if (out.status !== 200) {
    throw reject('ICTRL_RPC_HTTP', `rpc failed (${out.status}): ${JSON.stringify(out.json)}`);
  }
  if (out.json?.error) {
    throw reject(
      out.json.error.code || 'ICTRL_RPC_ERROR',
      out.json.error.message || JSON.stringify(out.json.error),
    );
  }
  return out.json?.result !== undefined ? out.json.result : out.json;
}

export function createOpenminisClient({
  host = process.env.SYNCNODE_ICTRL_BASE_URL || '',
  fetchImpl = globalThis.fetch,
  storePath = defaultTokenStorePath(),
} = {}) {
  const h = normalizeHost(host);
  return {
    host: h,
    protocol: 'openminis-jsonrpc-v1',
    fetchSchema: (opts) => fetchSchema(h, { fetchImpl, ...opts }),
    fetchWhoami: (opts) => fetchWhoami(h, { fetchImpl, ...opts }),
    pair: (opts) => pairOpenminis(h, { fetchImpl, storePath, ...opts }),
    call: (method, params, opts) => rpcCall(h, method, params, { fetchImpl, storePath, ...opts }),
  };
}

export const openminisCrypto = {
  hmacSha256,
  keystreamXor,
  x25519,
  normalizeHost,
};
