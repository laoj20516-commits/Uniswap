/**
 * Approval request lifecycle diagnosis. Codes reuse the R5.48 vocabulary from
 * syncnode-v2.4/web/pwa/device-binding-ui.js so lab and product reports read the same.
 * The lab adds what the real relay cannot report: a delivery receipt and a holder heartbeat,
 * which separate "holder offline" and "never delivered" from "delivered, awaiting decision".
 */
export const CATEGORY = Object.freeze({
  APPROVED: 'APPROVED',
  OFFLINE: 'OFFLINE',
  WAITING_UNDELIVERED: 'WAITING_UNDELIVERED',
  WAITING_DELIVERED: 'WAITING_DELIVERED',
  CLIENT_WAIT_ELAPSED: 'CLIENT_WAIT_ELAPSED',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  COMM_ERROR: 'COMM_ERROR',
  INVALID: 'INVALID',
});

const RESULT = {
  APPROVED: { code: 'DEVICE_APPROVAL_GRANTED', stage: 'HOLDER_APPROVED', terminal: true },
  OFFLINE: { code: 'HOLDER_OFFLINE', stage: 'HOLDER_PRESENCE', terminal: false },
  WAITING_UNDELIVERED: { code: 'DEVICE_APPROVAL_REQUIRED', stage: 'REQUEST_NOT_DELIVERED', terminal: false },
  WAITING_DELIVERED: { code: 'DEVICE_APPROVAL_REQUIRED', stage: 'HOLDER_APPROVAL_WAIT', terminal: false },
  CLIENT_WAIT_ELAPSED: { code: 'CLIENT_WAIT_ELAPSED', stage: 'HOLDER_APPROVAL_WAIT', terminal: false },
  REJECTED: { code: 'DEVICE_APPROVAL_REJECTED', stage: 'HOLDER_APPROVAL_REJECTED', terminal: true },
  EXPIRED: { code: 'DEVICE_APPROVAL_TIMEOUT', stage: 'HOLDER_APPROVAL_WAIT', terminal: true },
  COMM_ERROR: { code: 'DEVICE_RELAY_UNAVAILABLE', stage: 'RELAY_UNAVAILABLE', terminal: false },
  INVALID: { code: 'APPROVAL_REQUEST_INVALID', stage: 'REQUEST_VALIDATION', terminal: true },
};

export const DEFAULT_OFFLINE_AFTER_MS = 15_000;

function finite(n) {
  return typeof n === 'number' && Number.isFinite(n);
}

/**
 * @param {{
 *   request?: { status?: string, expiresAt?: number, deliveredAt?: number|null } | null,
 *   holder?: { lastSeenAt?: number|null } | null,
 *   now: number,
 *   transportError?: boolean,
 *   clientWaitElapsed?: boolean,
 *   offlineAfterMs?: number,
 * }} input
 */
export function classifyApproval({
  request,
  holder,
  now,
  transportError = false,
  clientWaitElapsed = false,
  offlineAfterMs = DEFAULT_OFFLINE_AFTER_MS,
}) {
  const pick = (category, extra = {}) => ({ category, ...RESULT[category], ...extra });

  // Status is unknown when the relay itself failed: never report reject or timeout here.
  if (transportError) return pick(CATEGORY.COMM_ERROR, { serverRequestStillValid: null });
  if (!request || typeof request !== 'object' || !finite(request.expiresAt) || !finite(now)) {
    return pick(CATEGORY.INVALID);
  }
  if (request.status === 'approved') return pick(CATEGORY.APPROVED);
  if (request.status === 'rejected') return pick(CATEGORY.REJECTED);
  if (request.status === 'expired' || now >= request.expiresAt) {
    return pick(CATEGORY.EXPIRED, { serverRequestStillValid: false });
  }

  const delivered = finite(request.deliveredAt);
  const lastSeen = holder?.lastSeenAt;
  const online = finite(lastSeen) && now - lastSeen <= offlineAfterMs;
  if (!online) return pick(CATEGORY.OFFLINE, { delivered, serverRequestStillValid: true });
  if (clientWaitElapsed) return pick(CATEGORY.CLIENT_WAIT_ELAPSED, { delivered, serverRequestStillValid: true });
  return pick(delivered ? CATEGORY.WAITING_DELIVERED : CATEGORY.WAITING_UNDELIVERED, {
    delivered,
    serverRequestStillValid: true,
  });
}
