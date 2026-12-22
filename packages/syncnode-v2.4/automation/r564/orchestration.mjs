/**
 * R5.64 thin orchestration façade.
 * Physical nav / gated Provider UI taps → AWAIT_HOLDER → existing HTTP/CLI (V3 / KV / R548 / R549).
 * Never auto-advances on tap reports (including PROVIDER_UI_TAPS_UNVERIFIED).
 */

export const NAV_AWAIT_HOLDER = 'NAVIGATION_ONLY_COMPLETE_AWAIT_HOLDER';
export const TAPS_UNVERIFIED = 'TAPS_EXECUTED_UNVERIFIED';
export const PROVIDER_UI_TAPS_UNVERIFIED = 'PROVIDER_UI_TAPS_UNVERIFIED';

/** Statuses that must pause for human holder — do not call vault/R548/R549 automatically. */
export const HOLDER_GATES = new Set([NAV_AWAIT_HOLDER, TAPS_UNVERIFIED, PROVIDER_UI_TAPS_UNVERIFIED]);

/**
 * @param {{ navigationStatus?: string, holderConfirmed?: boolean }} input
 * @returns {{ next: string, autoAdvance: false, allowedApis: string[] }}
 */
export function planNext({ navigationStatus = null, holderConfirmed = false } = {}) {
  if (HOLDER_GATES.has(navigationStatus) && !holderConfirmed) {
    return {
      next: 'AWAIT_HOLDER',
      autoAdvance: false,
      allowedApis: [],
      message: navigationStatus === PROVIDER_UI_TAPS_UNVERIFIED
        ? 'Provider UI taps are unverified; holder must complete real Owner sign (validateOwnerTransaction)'
        : 'Sensitive actions require holder; do not advance on nav/tap reports',
    };
  }
  if (!holderConfirmed) {
    return {
      next: 'AWAIT_HOLDER_OR_SKIP_NAV',
      autoAdvance: false,
      allowedApis: [],
      message: 'Optional nav may be skipped; holder still required before wallet stages',
    };
  }
  // After explicit holder confirmation, operators use existing interfaces manually / via CLI.
  return {
    next: 'HOLDER_CONFIRMED_USE_EXISTING_INTERFACES',
    autoAdvance: false,
    allowedApis: [
      '/api/r537/*',
      '/api/owner-backup/*',
      '/api/owner-vault/password/unlock',
      '/api/r548/*',
      'npm run r549:verify-permissions',
      'npm run r549:sign-and-broadcast',
      'npm run r549:confirm-receipt',
      'npm run r564:evidence-check',
    ],
    message: 'Run existing V2.5 / R5.37.1 / KeyVault / R5.48 / R5.49 under their own gates',
  };
}

export function assertNoAutoAdvance(navigationReport = {}) {
  const status = navigationReport.status || navigationReport.result;
  if (HOLDER_GATES.has(status) && navigationReport.autoAdvance === true) {
    throw Object.assign(new Error('AUTO_ADVANCE_FORBIDDEN'), { code: 'AUTO_ADVANCE_FORBIDDEN' });
  }
  if (navigationReport.production_e2e_success === true && HOLDER_GATES.has(status)) {
    throw Object.assign(new Error('NAV_CANNOT_SET_E2E'), { code: 'NAV_CANNOT_SET_E2E' });
  }
  return true;
}
