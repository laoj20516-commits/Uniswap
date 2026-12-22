const TRANSIENT_STATUS = new Set([502, 503, 504]);
const TRANSIENT_CODES = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN']);

export function isTransientRelayError(e) {
  return TRANSIENT_STATUS.has(e?.status) || TRANSIENT_CODES.has(e?.code);
}

export function transientBackoffMs(consecutiveFailures) {
  return Math.min(2000 * 2 ** Math.max(0, consecutiveFailures - 1), 15_000);
}
