import {
  Action,
  AuthenticationTypes,
  Authenticator,
  RegistrationOptions_AuthenticatorAttachment as AuthenticatorAttachment,
  RegistrationOptions,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb'
import {
  fetchChallengeRequest,
  fetchCreateWalletRequest,
  fetchDeleteAuthenticatorRequest,
  fetchDisconnectRequest,
  fetchExportSeedPhraseRequest,
  fetchListAuthenticatorsRequest,
  fetchRegisterNewAuthenticatorRequest,
  fetchSignMessagesRequest,
  fetchSignTransactionRequest,
  fetchSignTypedDataRequest,
  fetchWalletSigninRequest,
} from 'uniswap/src/data/rest/embeddedWallet/requests'
import {
  authenticatePasskey,
  isWebAuthnInvalidDevDomainError,
  registerPasskey,
} from 'uniswap/src/features/passkey/passkey'
import { isAddress } from 'utilities/src/addresses'
import { getLogger } from 'utilities/src/logger/logger'
import { parseEmbeddedWalletLocalStubError } from 'uniswap/src/features/passkey/embeddedWalletStubErrors'

export {
  Action,
  Authenticator,
  RegistrationOptions_AuthenticatorAttachment as AuthenticatorAttachment,
  AuthenticatorNameType,
} from '@uniswap/client-embeddedwallet/dist/uniswap/embeddedwallet/v1/service_pb'

// Registration
async function registerNewPasskey({
  username,
  authenticatorAttachment,
  action,
}: {
  username?: string
  authenticatorAttachment?: AuthenticatorAttachment
  action?: Action
} = {}): Promise<string | undefined> {
  const options: RegistrationOptions = { authenticatorAttachment, username } as RegistrationOptions
  try {
    const challenge = await fetchChallengeRequest({
      type: AuthenticationTypes.PASSKEY_REGISTRATION,
      action: action ?? Action.CREATE_WALLET,
      options,
    })
    return await registerPasskey(challenge.challengeOptions)
  } catch (registrationError: unknown) {
    if (registrationError instanceof Error && registrationError.name === 'AbortError') {
      getLogger().debug('embeddedWallet.ts', 'registerNewPasskey', 'User aborted registration')
    } else if (isWebAuthnInvalidDevDomainError(registrationError)) {
      getLogger().debug(
        'embeddedWallet.ts',
        'registerNewPasskey',
        'WebAuthn unavailable on 127.0.0.1 — use http://localhost in development',
      )
    } else {
      getLogger().debug(
        'embeddedWallet.ts',
        'registerNewPasskey',
        `Error during registration: ${registrationError}`,
      )
    }
    throw registrationError
  }
}

export async function createNewEmbeddedWallet(unitag: string): Promise<`0x${string}` | undefined> {
  try {
    const passkeyCredential = await registerNewPasskey({ username: unitag })
    if (!passkeyCredential) {
      return undefined
    }

    const createWalletResp = await fetchCreateWalletRequest({ credential: passkeyCredential })
    if (createWalletResp?.walletAddress) {
      getLogger().debug(
        'embeddedWallet.ts',
        'createNewEmbeddedWallet',
        `New wallet created: ${createWalletResp.walletAddress}`,
      )
      if (!isAddress(createWalletResp.walletAddress)) {
        getLogger().error(new Error('Invalid address returned from create wallet response'), {
          tags: {
            file: 'embeddedWallet.ts',
            function: 'createNewEmbeddedWallet',
          },
        })
        return undefined
      }
      return createWalletResp.walletAddress as `0x${string}`
    }
    return undefined
  } catch (error) {
    const stubError = parseEmbeddedWalletLocalStubError(error)
    if (stubError) {
      getLogger().warn('embeddedWallet.ts', 'createNewEmbeddedWallet', stubError.devHint, {
        stubErrorCode: stubError.stubErrorCode,
      })
      throw stubError
    }
    if (isWebAuthnInvalidDevDomainError(error)) {
      getLogger().debug(
        'embeddedWallet.ts',
        'createNewEmbeddedWallet',
        'WebAuthn unavailable on 127.0.0.1 — use http://localhost in development',
      )
    } else if (
      error instanceof Error &&
      (error.name === 'AbortError' ||
        error.name === 'NotAllowedError' ||
        /timed out or was not allowed/i.test(error.message))
    ) {
      getLogger().warn(
        'embeddedWallet.ts',
        'createNewEmbeddedWallet',
        'Passkey registration canceled or timed out',
      )
    } else {
      getLogger().error(error, {
        tags: {
          file: 'embeddedWallet.ts',
          function: 'createNewEmbeddedWallet',
        },
      })
    }
    throw error
  }
}

// Authentication

export async function authenticateWithPasskey(action: Action): Promise<string | undefined> {
  try {
    const challenge = await fetchChallengeRequest({
      type: AuthenticationTypes.PASSKEY_AUTHENTICATION,
      action,
    })
    return await authenticatePasskey(challenge.challengeOptions)
  } catch (error: unknown) {
    if (error instanceof Error && error.name === 'AbortError') {
      getLogger().debug(
        'embeddedWallet.ts',
        'authenticateWithPasskey',
        'User aborted the WebAuthn authentication ceremony',
      )
    } else if (
      error instanceof Error &&
      (error.name === 'NotAllowedError' || /timed out or was not allowed/i.test(error.message))
    ) {
      getLogger().warn(
        'embeddedWallet.ts',
        'authenticateWithPasskey',
        'Passkey prompt canceled or timed out',
        { action: Action[action] ?? action },
      )
    } else if (isWebAuthnInvalidDevDomainError(error)) {
      getLogger().debug(
        'embeddedWallet.ts',
        'authenticateWithPasskey',
        'WebAuthn unavailable on 127.0.0.1 — use http://localhost in development',
      )
    } else {
      getLogger().error(new Error('Error during passkey authentication', { cause: error }), {
        tags: {
          file: 'embeddedWallet.ts',
          function: 'authenticateWithPasskey',
        },
        extra: { action: Action[action] ?? action },
      })
    }
    throw error
  }
}

export async function authenticateWithPasskeyForSeedPhraseExport(): Promise<string | undefined> {
  return await authenticateWithPasskey(Action.EXPORT_SEED_PHRASE)
}

export async function signInWithPasskey(): Promise<`0x${string}` | undefined> {
  try {
    const credential = await authenticateWithPasskey(Action.WALLET_SIGNIN)
    if (!credential) {
      return undefined
    }
    const signInResp = await fetchWalletSigninRequest({ credential })
    if (signInResp?.walletAddress) {
      return signInResp.walletAddress as `0x${string}`
    }
    return undefined
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'signInWithPasskey',
      },
    })
    throw error
  }
}

export async function signMessagesWithPasskey(messages: string[]): Promise<string[] | undefined> {
  try {
    const credential = await authenticateWithPasskey(Action.SIGN_MESSAGES)
    const signedMessagesResp = await fetchSignMessagesRequest({ messages, credential })
    return signedMessagesResp.signedMessages
  } catch (error) {
    if (
      error instanceof Error &&
      (error.name === 'AbortError' ||
        error.name === 'NotAllowedError' ||
        /timed out or was not allowed/i.test(error.message))
    ) {
      throw error
    }
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'signMessagesWithPasskey',
      },
    })
    throw error
  }
}

export async function signTransactionWithPasskey(
  transactions: string[],
): Promise<string[] | undefined> {
  try {
    const credential = await authenticateWithPasskey(Action.SIGN_TRANSACTIONS)
    const signedTransactionResp = await fetchSignTransactionRequest({
      transactions,
      credential,
    })
    return signedTransactionResp.signedTransactions
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'signTransactionWithPasskey',
      },
    })
    throw error
  }
}

export async function signTypedDataWithPasskey(
  typedDataBatch: string[],
): Promise<string[] | undefined> {
  try {
    const credential = await authenticateWithPasskey(Action.SIGN_TYPED_DATA_BATCH)
    const signedTypedDataResp = await fetchSignTypedDataRequest({
      typedDataBatch,
      credential,
    })
    return signedTypedDataResp.signature
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'signTypedDataWithPasskey',
      },
    })
    throw error
  }
}

export async function exportEncryptedSeedPhrase(
  encryptionKey: string,
): Promise<string | undefined> {
  try {
    const credential = await authenticateWithPasskey(Action.EXPORT_SEED_PHRASE)
    if (!credential) {
      return undefined
    }
    const seedPhraseResp = await fetchExportSeedPhraseRequest({
      encryptionKey,
      credential,
    })
    return seedPhraseResp.encryptedSeedPhrase
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'exportEncryptedSeedPhrase',
      },
    })
    throw error
  }
}

export async function disconnectWallet(): Promise<void> {
  try {
    await fetchDisconnectRequest()
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'disconnectWallet',
      },
    })
    throw error
  }
}

/**
 * Coalesce concurrent ListAuthenticators (React StrictMode double-mount).
 * Call {@link invalidateListAuthenticatorsCoalesce} after RegisterNewAuthenticator so a
 * post-register refresh never joins a pre-register in-flight list (stale length).
 */
let listAuthenticatorsInFlight: Promise<Authenticator[]> | null = null
let listAuthenticatorsEpoch = 0

export function invalidateListAuthenticatorsCoalesce(): void {
  listAuthenticatorsEpoch += 1
  listAuthenticatorsInFlight = null
}

export async function listAuthenticators(): Promise<Authenticator[]> {
  if (listAuthenticatorsInFlight) {
    return listAuthenticatorsInFlight
  }
  const epochAtStart = listAuthenticatorsEpoch
  const run = (async (): Promise<Authenticator[]> => {
    try {
      const credential = await authenticateWithPasskey(Action.LIST_AUTHENTICATORS)
      if (!credential) {
        return []
      }
      const listAuthenticatorsResp = await fetchListAuthenticatorsRequest({
        credential: JSON.stringify(credential),
      })
      return listAuthenticatorsResp.authenticators ?? []
    } catch (error) {
      getLogger().error(error, {
        tags: {
          file: 'embeddedWallet.ts',
          function: 'listAuthenticators',
        },
      })
      throw error
    }
  })().finally(() => {
    if (listAuthenticatorsEpoch === epochAtStart && listAuthenticatorsInFlight === run) {
      listAuthenticatorsInFlight = null
    }
  })
  listAuthenticatorsInFlight = run
  return run
}

/** Coalesce StrictMode / remount duplicate RegisterNewAuthenticator for the same verify credential. */
const registerNewAuthenticatorInFlight = new Map<string, Promise<boolean | undefined>>()

export async function registerNewAuthenticator({
  authenticatorAttachment,
  existingCredential,
  username,
}: {
  authenticatorAttachment: AuthenticatorAttachment
  existingCredential?: string
  username?: string
}): Promise<boolean | undefined> {
  const coalesceKey = existingCredential ?? ''
  const existing = registerNewAuthenticatorInFlight.get(coalesceKey)
  if (existing) {
    return existing
  }

  const run = (async (): Promise<boolean | undefined> => {
    try {
      const newPasskeyCredential = await registerNewPasskey({
        authenticatorAttachment,
        action: Action.REGISTER_NEW_AUTHENTICATION_TYPES,
        username,
      })
      if (newPasskeyCredential && existingCredential) {
        await fetchRegisterNewAuthenticatorRequest({
          newCredential: newPasskeyCredential,
          newAuthenticationType: AuthenticationTypes.PASSKEY_REGISTRATION,
          existingCredential,
          existingAuthenticationType: AuthenticationTypes.PASSKEY_AUTHENTICATION,
        })
        // Next list must not join a pre-register ceremony.
        invalidateListAuthenticatorsCoalesce()
        return true
      }
      return false
    } catch (error) {
      getLogger().error(error, {
        tags: {
          file: 'embeddedWallet.ts',
          function: 'registerNewAuthenticator',
        },
      })
      throw error
    }
  })().finally(() => {
    if (registerNewAuthenticatorInFlight.get(coalesceKey) === run) {
      registerNewAuthenticatorInFlight.delete(coalesceKey)
    }
  })

  // Register before the async body hits its first await so a sync re-entry joins this promise.
  registerNewAuthenticatorInFlight.set(coalesceKey, run)
  return run
}

export async function deleteAuthenticator({
  authenticator,
  credential,
}: {
  authenticator: Authenticator
  credential?: string
}): Promise<boolean | undefined> {
  try {
    if (credential) {
      await fetchDeleteAuthenticatorRequest({
        credential,
        authenticationType: AuthenticationTypes.PASSKEY_AUTHENTICATION,
        authenticatorId: authenticator.id,
        authenticatorType: authenticator.type,
      })
      return true
    }
    return false
  } catch (error) {
    getLogger().error(error, {
      tags: {
        file: 'embeddedWallet.ts',
        function: 'deleteAuthenticator',
      },
    })
    throw error
  }
}
