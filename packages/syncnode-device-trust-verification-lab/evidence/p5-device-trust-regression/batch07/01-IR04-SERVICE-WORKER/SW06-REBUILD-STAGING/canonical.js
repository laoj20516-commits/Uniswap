/** JCS-aligned canonical JSON matching Node `policy.canonical` / iOS `canonicalJSON`. */
export function canonical(value) {
  const seen = new Set();
  function visit(v) {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') {
      if (!Number.isSafeInteger(v) || Object.is(v, -0)) throw Error('Noncanonical number');
      return v;
    }
    if (typeof v !== 'object' || seen.has(v)) throw Error('Noncanonical or cyclic value');
    if (Array.isArray(v)) {
      seen.add(v);
      const out = v.map(visit);
      seen.delete(v);
      return out;
    }
    seen.add(v);
    const out = Object.create(null);
    for (const k of Object.keys(v).sort()) out[k] = visit(v[k]);
    seen.delete(v);
    return out;
  }
  const encode = (v) => {
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(encode).join(',') + ']';
    return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + encode(v[k])).join(',') + '}';
  };
  return encode(visit(value));
}

/** SHA-256 hex. Strings are UTF-8; Uint8Array/ArrayBuffer are hashed as raw bytes (deviceId = sha256(SPKI)). */
export async function sha256Hex(input) {
  const data =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof ArrayBuffer || ArrayBuffer.isView(input)
        ? input
        : (() => {
            throw Error('sha256Hex expects string or BufferSource');
          })();
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function bytesToBase64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function base64UrlToBytes(s) {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  return base64ToBytes(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
}
