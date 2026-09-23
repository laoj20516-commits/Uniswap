import {
  EmbeddedWalletLocalStubError,
  parseEmbeddedWalletLocalStubError,
} from 'uniswap/src/features/passkey/embeddedWalletStubErrors'

describe('embeddedWalletStubErrors', () => {
  it('should parse AUTH_CREDENTIAL_ON_CREATE_WALLET hint from JSON error message', () => {
    const body = JSON.stringify({
      code: 'INVALID_ARGUMENT',
      stubErrorCode: 'AUTH_CREDENTIAL_ON_CREATE_WALLET',
      hint: 'Use Create a new passkey',
    })
    const parsed = parseEmbeddedWalletLocalStubError(new Error(body))
    expect(parsed).toBeInstanceOf(EmbeddedWalletLocalStubError)
    expect(parsed?.stubErrorCode).toBe('AUTH_CREDENTIAL_ON_CREATE_WALLET')
    expect(parsed?.devHint).toBe('Use Create a new passkey')
  })

  it('should detect AUTH_CREDENTIAL_ON_CREATE_WALLET from plain message text', () => {
    const parsed = parseEmbeddedWalletLocalStubError(
      new Error('Passkey registration failed AUTH_CREDENTIAL_ON_CREATE_WALLET'),
    )
    expect(parsed?.stubErrorCode).toBe('AUTH_CREDENTIAL_ON_CREATE_WALLET')
    expect(parsed?.devHint).toMatch(/Create a new passkey/i)
  })

  it('should return null for unrelated errors', () => {
    expect(parseEmbeddedWalletLocalStubError(new Error('network down'))).toBeNull()
  })
})
