import {
  classifyWalletSignAuthorizationRpcError,
  getJsonRpcErrorCode,
  isWalletSignAuthorizationUnavailableError,
} from 'uniswap/src/features/smartWallet/eip7702/walletSignAuthorizationRpc'

describe('walletSignAuthorizationRpc', () => {
  describe('getJsonRpcErrorCode', () => {
    it('should coerce string codes and walk cause / originalError', () => {
      expect(getJsonRpcErrorCode({ code: '-32601' })).toBe(-32601)
      expect(getJsonRpcErrorCode({ cause: { code: -32601 } })).toBe(-32601)
      expect(
        getJsonRpcErrorCode({ data: { originalError: { code: -32601, message: 'Method not found' } } }),
      ).toBe(-32601)
    })
  })

  describe('classifyWalletSignAuthorizationRpcError', () => {
    it('should classify method-missing as unsupported', () => {
      expect(classifyWalletSignAuthorizationRpcError({ code: -32601, message: 'Method not found' })).toBe(
        'unsupported',
      )
      expect(
        classifyWalletSignAuthorizationRpcError(
          new Error('The method "wallet_signAuthorization" does not exist / is not available.'),
        ),
      ).toBe('unsupported')
      expect(classifyWalletSignAuthorizationRpcError({ cause: { code: '-32601' } })).toBe('unsupported')
    })

    it('should classify invalid params and user reject as supported', () => {
      expect(classifyWalletSignAuthorizationRpcError({ code: -32602, message: 'Invalid params' })).toBe(
        'supported',
      )
      expect(classifyWalletSignAuthorizationRpcError({ code: 4001, message: 'User rejected the request.' })).toBe(
        'supported',
      )
    })

    it('should classify timeouts and internal errors as transient', () => {
      expect(classifyWalletSignAuthorizationRpcError({ code: -32002, message: 'Request already pending' })).toBe(
        'transient',
      )
      expect(classifyWalletSignAuthorizationRpcError({ code: -32603, message: 'Internal error' })).toBe(
        'transient',
      )
      expect(classifyWalletSignAuthorizationRpcError(new Error('Failed to fetch'))).toBe('transient')
      expect(classifyWalletSignAuthorizationRpcError(new Error('timeout'))).toBe('transient')
    })
  })

  describe('isWalletSignAuthorizationUnavailableError', () => {
    it('should return true for JSON-RPC method not found code', () => {
      expect(
        isWalletSignAuthorizationUnavailableError({ code: -32601, message: 'Method not found' }),
      ).toBe(true)
    })

    it('should return true for MetaMask method missing message', () => {
      expect(
        isWalletSignAuthorizationUnavailableError(
          new Error('The method "wallet_signAuthorization" does not exist / is not available.'),
        ),
      ).toBe(true)
    })

    it('should return false for invalid params errors', () => {
      expect(
        isWalletSignAuthorizationUnavailableError({ code: -32602, message: 'Invalid params' }),
      ).toBe(false)
    })

    it('should return false for transient errors (not permanent unsupported)', () => {
      expect(isWalletSignAuthorizationUnavailableError(new Error('Failed to fetch'))).toBe(false)
    })
  })
})
