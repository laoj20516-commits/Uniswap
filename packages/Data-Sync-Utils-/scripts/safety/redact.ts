const SENSITIVE_KEY = /(private.?key|node.?key|secret|mnemonic|seed|signature)/i;

export function redactSensitiveValues(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(item => redactSensitiveValues(item));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) ? '[REDACTED]' : redactSensitiveValues(item),
    ])
  );
}
