import {
  ExtensionPasskeySignInDenialReason,
  type ExtensionPasskeySignInDenialReason as ExtensionPasskeySignInDenialReasonType,
} from 'uniswap/src/features/passkey/extensionPasskeySignInDenialReason'

/** @deprecated Import `ExtensionPasskeySignInDenialReason` from `uniswap/src/features/passkey/extensionPasskeySignInDenialReason` */
export const ReferrerDenialReason = ExtensionPasskeySignInDenialReason

export type ReferrerDenialReason = ExtensionPasskeySignInDenialReasonType

const DENIAL_MESSAGE_KEYS: Record<ExtensionPasskeySignInDenialReasonType, string> = {
  [ExtensionPasskeySignInDenialReason.ExtensionUnavailable]:
    'extensionPasskeyLogInPopUp.extensionUnavailable',
  [ExtensionPasskeySignInDenialReason.MissingRequestId]: 'extensionPasskeyLogInPopUp.missingRequestId',
  [ExtensionPasskeySignInDenialReason.VerificationTimedOut]:
    'extensionPasskeyLogInPopUp.verificationTimedOut',
  [ExtensionPasskeySignInDenialReason.InvalidExtensionResponse]:
    'extensionPasskeyLogInPopUp.invalidExtensionResponse',
}

export function getReferrerDenialMessageKey(reason: ExtensionPasskeySignInDenialReasonType): string {
  return DENIAL_MESSAGE_KEYS[reason]
}
