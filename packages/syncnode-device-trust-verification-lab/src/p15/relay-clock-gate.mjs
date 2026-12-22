/**
 * P5-D02-RELAY-CLOCK-DEPENDENCY — LAB-ONLY safe wrapper around the production `relay-clock.js` helper.
 *
 * Findings it models (production module is NOT changed):
 *  - `syncRelayClock()` has no timeout, so an unresponsive `/device/time` hangs its caller forever;
 *  - it accepts any safe-integer `serverTime` (also negative / tiny), then stores an absurd offset.
 *
 * This gate (dependency-injected so it runs in Node and in a browser page):
 *  - bounds the request with an AbortController timeout (always cleared);
 *  - validates the response BEFORE the production helper can commit an offset;
 *  - maps every failure to BLOCKED (never retried, never "ready");
 *  - never reports readiness: a synced clock is only a precondition, `readyClaim` is always false.
 */
export const RELAY_CLOCK_FORMAL_FLAGS = Object.freeze({
  DEVICE_TRUST_VERIFIED: false,
  DEVICE_APPROVAL_ISSUED: false,
  REAL_WALLET_V3_IMPORT_ALLOWED: false,
  BROADCAST_ENABLED: false,
  PRODUCTION_E2E_SUCCESS: false,
});

export function createRelayClockGate({
  syncRelayClock,
  relayClockOffsetMs,
  fetchImpl = (...args) => fetch(...args),
  now = () => Date.now(),
  timeoutMs = 3000,
  maxSkewMs = 5 * 60_000,
} = {}) {
  if (typeof syncRelayClock !== 'function' || typeof relayClockOffsetMs !== 'function') {
    throw new TypeError('syncRelayClock and relayClockOffsetMs are required');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0 || !Number.isSafeInteger(maxSkewMs) || maxSkewMs <= 0) {
    throw new RangeError('timeoutMs and maxSkewMs must be positive safe integers');
  }

  const blocked = (code, detail) => ({
    status: 'BLOCKED', code, detail, readyClaim: false, ...RELAY_CLOCK_FORMAL_FLAGS,
  });

  const guardedFetch = async (url, init = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {...init, signal: controller.signal});
      if (response.ok) {
        const body = await response.clone().json().catch(() => null);
        const serverTime = body?.serverTime;
        if (!Number.isSafeInteger(serverTime) || serverTime <= 0 || Math.abs(serverTime - now()) > maxSkewMs) {
          throw Object.assign(new Error('relay clock response implausible'), {labCode: 'CLOCK_RESPONSE_IMPLAUSIBLE'});
        }
      }
      return response; // non-ok responses are left to the production helper, which rejects them
    } catch (error) {
      if (controller.signal.aborted) throw Object.assign(new Error('relay clock timeout'), {labCode: 'CLOCK_TIMEOUT'});
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    async run() {
      try {
        const result = await syncRelayClock({fetchImpl: guardedFetch, force: true});
        const offsetMs = relayClockOffsetMs();
        if (!result?.ok || !Number.isSafeInteger(offsetMs) || Math.abs(offsetMs) > maxSkewMs) {
          return blocked('CLOCK_RESPONSE_IMPLAUSIBLE', 'offset outside accepted bounds');
        }
        return {
          status: 'CLOCK_SYNCED', code: 'OK', offsetMs, readyClaim: false, ...RELAY_CLOCK_FORMAL_FLAGS,
        };
      } catch (error) {
        if (error?.labCode) return blocked(error.labCode, error.message);
        if (error?.code === 'RELAY_CLOCK_SYNC_FAILED') return blocked('CLOCK_SYNC_FAILED', error.message);
        return blocked('CLOCK_UNAVAILABLE', String(error?.message || error).slice(0, 120));
      }
    },
  };
}
