/**
 * W09 — Device Authentication probe (WebAuthn / Passkey).
 * Does not mock credentials.create; only detects API presence.
 * Production flows remain in webauthn.js / device-registration.js.
 */
export function probeWebAuthn(opts = {}) {
  const hasCredentials = typeof opts.credentials !== 'undefined'
    ? Boolean(opts.credentials && typeof opts.credentials.create === 'function')
    : Boolean(
      typeof globalThis.navigator !== 'undefined'
      && globalThis.navigator.credentials
      && typeof globalThis.navigator.credentials.create === 'function',
    );
  const isSecureContext = typeof opts.isSecureContext === 'boolean'
    ? opts.isSecureContext
    : (typeof globalThis.isSecureContext === 'boolean'
      ? globalThis.isSecureContext
      : (typeof process !== 'undefined' && Boolean(process.versions?.node)));
  return {
    module: 'W09',
    hasCredentials,
    isSecureContext,
    // Node W10 host has no WebAuthn authenticator — probe reports availability only.
    ok: isSecureContext === true,
    note: hasCredentials
      ? 'WebAuthn API present — use webauthn.js for real ceremony'
      : 'WebAuthn API absent in this host (expected under Node regression)',
    PRODUCTION_E2E_SUCCESS: false,
  };
}
