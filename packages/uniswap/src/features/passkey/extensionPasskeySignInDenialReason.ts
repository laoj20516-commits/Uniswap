/**
 * Denial reasons for the extension ↔ web passkey sign-in popup (`/auth/passkey/extension`).
 * Logged as `InterfaceEventNameLocal.ExtensionPasskeySignInReferrerDenied` (WEB-6376).
 */
export const ExtensionPasskeySignInDenialReason = {
  ExtensionUnavailable: 'extension_unavailable',
  MissingRequestId: 'missing_request_id',
  VerificationTimedOut: 'verification_timed_out',
  InvalidExtensionResponse: 'invalid_extension_response',
} as const

export type ExtensionPasskeySignInDenialReason =
  (typeof ExtensionPasskeySignInDenialReason)[keyof typeof ExtensionPasskeySignInDenialReason]
