/** WebCrypto ECDSA raw r||s → DER (relay / Node verify). Shared by lab + production paths. */

export function rawEcdsaToDer(raw) {
  if (!(raw instanceof Uint8Array) || raw.length !== 64) {
    throw Error('Unexpected ECDSA signature length');
  }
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
