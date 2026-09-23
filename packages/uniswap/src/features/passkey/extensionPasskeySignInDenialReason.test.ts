import {
  ExtensionPasskeySignInDenialReason,
  type ExtensionPasskeySignInDenialReason as ExtensionPasskeySignInDenialReasonType,
} from 'uniswap/src/features/passkey/extensionPasskeySignInDenialReason'
import { InterfaceEventNameLocal } from 'uniswap/src/features/telemetry/constants/interface'
import { InterfacePageNameLocal } from 'uniswap/src/features/telemetry/constants/trace'
import type { UniverseEventProperties } from 'uniswap/src/features/telemetry/types'

describe('ExtensionPasskeySignInDenialReason', () => {
  it('should satisfy ExtensionPasskeySignInReferrerDenied event properties', () => {
    const props: UniverseEventProperties[InterfaceEventNameLocal.ExtensionPasskeySignInReferrerDenied] =
      {
        denialReason: ExtensionPasskeySignInDenialReason.MissingRequestId,
        page: InterfacePageNameLocal.ExtensionPasskeySignInPage,
      }

    const reason: ExtensionPasskeySignInDenialReasonType =
      props.denialReason as ExtensionPasskeySignInDenialReasonType
    expect(reason).toBe('missing_request_id')
  })
})
