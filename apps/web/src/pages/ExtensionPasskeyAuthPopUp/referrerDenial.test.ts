import { ExtensionPasskeySignInDenialReason } from 'uniswap/src/features/passkey/extensionPasskeySignInDenialReason'
import {
  getReferrerDenialMessageKey,
  ReferrerDenialReason,
} from 'pages/ExtensionPasskeyAuthPopUp/referrerDenial'

describe('getReferrerDenialMessageKey', () => {
  it('should map each denial reason to a distinct i18n key', () => {
    expect(getReferrerDenialMessageKey(ReferrerDenialReason.ExtensionUnavailable)).toBe(
      'extensionPasskeyLogInPopUp.extensionUnavailable',
    )
    expect(getReferrerDenialMessageKey(ReferrerDenialReason.MissingRequestId)).toBe(
      'extensionPasskeyLogInPopUp.missingRequestId',
    )
    expect(getReferrerDenialMessageKey(ReferrerDenialReason.VerificationTimedOut)).toBe(
      'extensionPasskeyLogInPopUp.verificationTimedOut',
    )
    expect(getReferrerDenialMessageKey(ReferrerDenialReason.InvalidExtensionResponse)).toBe(
      'extensionPasskeyLogInPopUp.invalidExtensionResponse',
    )
    expect(ReferrerDenialReason).toBe(ExtensionPasskeySignInDenialReason)
  })
})
