import { ConnectError } from '@connectrpc/connect'

/** Parsed from local embedded-wallet stub JSON (`embeddedWalletLocalStub.ts`). */
export type EmbeddedWalletStubErrorCode =
  | 'AUTH_CREDENTIAL_ON_CREATE_WALLET'
  | 'REG_CREDENTIAL_ON_WALLET_SIGNIN'
  | 'INVALID_CREDENTIAL_PAYLOAD'
  | 'INVALID_CLIENT_DATA'
  | 'CREDENTIAL_NOT_IN_LOCAL_STUB'
  | 'WEBAUTHN_ASN1_SCHEMA_MISMATCH'
  | 'STUB_HANDLER_EXCEPTION'
  | (string & {})

export class EmbeddedWalletLocalStubError extends Error {
  readonly stubErrorCode: EmbeddedWalletStubErrorCode
  readonly devHint: string

  constructor(stubErrorCode: EmbeddedWalletStubErrorCode, devHint: string, message?: string) {
    super(message ?? devHint)
    this.name = 'EmbeddedWalletLocalStubError'
    this.stubErrorCode = stubErrorCode
    this.devHint = devHint
  }
}

function tryParseStubJson(text: string): {
  stubErrorCode?: string
  hint?: string
  message?: string
} | null {
  try {
    const parsed = JSON.parse(text) as Record<string, unknown>
    if (parsed && typeof parsed === 'object') {
      return {
        stubErrorCode: typeof parsed.stubErrorCode === 'string' ? parsed.stubErrorCode : undefined,
        hint: typeof parsed.hint === 'string' ? parsed.hint : undefined,
        message: typeof parsed.message === 'string' ? parsed.message : undefined,
      }
    }
  } catch {
    /* not JSON */
  }
  return null
}

/**
 * Extract local stub `hint` / `stubErrorCode` from ConnectRPC errors (CreateWallet 400).
 */
export function parseEmbeddedWalletLocalStubError(error: unknown): EmbeddedWalletLocalStubError | null {
  if (error instanceof EmbeddedWalletLocalStubError) {
    return error
  }

  const candidates: string[] = []
  if (error instanceof ConnectError) {
    candidates.push(error.rawMessage, error.message)
  } else if (error instanceof Error) {
    candidates.push(error.message)
  }

  for (const text of candidates) {
    const parsed = tryParseStubJson(text)
    if (parsed?.stubErrorCode && parsed.hint) {
      return new EmbeddedWalletLocalStubError(parsed.stubErrorCode, parsed.hint, parsed.message)
    }
    if (/AUTH_CREDENTIAL_ON_CREATE_WALLET/i.test(text)) {
      return new EmbeddedWalletLocalStubError(
        'AUTH_CREDENTIAL_ON_CREATE_WALLET',
        'CreateWallet expects a new passkey (webauthn.create). Clear localhost passkeys in Chrome (chrome://settings/passkeys), open http://localhost:3000, then choose "Create a new passkey".',
      )
    }
  }

  return null
}

export function getEmbeddedWalletLocalStubUserMessage(error: unknown): string | undefined {
  return parseEmbeddedWalletLocalStubError(error)?.devHint
}
