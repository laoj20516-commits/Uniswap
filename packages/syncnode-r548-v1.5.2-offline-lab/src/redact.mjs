const SENSITIVE_KEY = /(private|secret|mnemonic|seed|password|passphrase|token|signature|wrapkey|ikm|ciphertext)/i;
const SAFE_FLAG = /^(has|is)[A-Z]/;

/**
 * Deterministic redaction for logs and reports. Boolean status flags (hasX / isX)
 * survive so diagnostics stay readable; any value under a sensitive key is dropped.
 */
export function redact(value, seen = new WeakSet()) {
  if (value === null || typeof value !== 'object') return value;
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, seen));
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY.test(k) && !SAFE_FLAG.test(k)) {
      out[k] = '[REDACTED]';
      continue;
    }
    out[k] = redact(v, seen);
  }
  return out;
}

export function safeStringify(value) {
  try {
    return JSON.stringify(redact(value));
  } catch {
    return JSON.stringify({ error: 'SERIALIZE_FAILED' });
  }
}
