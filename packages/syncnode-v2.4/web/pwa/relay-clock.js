/**
 * Align browser Date.now() with V2.4 relay wall clock before signed envelopes.
 * Relay auth rejects |skew| > 60s as "invalid signed envelope" (enroll has no timestamp check).
 */

let offsetMs = 0;
let syncedAt = 0;

/** @returns {number} Approximate relay unix ms */
export function relayNow() {
  return Date.now() + offsetMs;
}

export function relayClockOffsetMs() {
  return offsetMs;
}

/**
 * GET /device/time → { serverTime }. Safe to call often; refreshes if older than 30s.
 * @param {{ fetchImpl?: typeof fetch, force?: boolean }} [opts]
 */
export async function syncRelayClock({ fetchImpl = fetch, force = false } = {}) {
  if (!force && syncedAt && Date.now() - syncedAt < 30_000) {
    return { ok: true, offsetMs, serverTime: relayNow(), cached: true };
  }
  const t0 = Date.now();
  const response = await fetchImpl('/device/time', {
    method: 'GET',
    cache: 'no-store',
    headers: { accept: 'application/json' },
  });
  const t1 = Date.now();
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !Number.isSafeInteger(body.serverTime)) {
    throw Object.assign(new Error(body.error || 'relay time sync failed'), {
      code: 'RELAY_CLOCK_SYNC_FAILED',
    });
  }
  const rtt = Math.max(0, t1 - t0);
  // Mid-RTT estimate: phone local at receipt vs server at send ≈ serverTime + rtt/2
  offsetMs = body.serverTime + Math.floor(rtt / 2) - t1;
  syncedAt = t1;
  return { ok: true, offsetMs, serverTime: body.serverTime, rtt, cached: false };
}
