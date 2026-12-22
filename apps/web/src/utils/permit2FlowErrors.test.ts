import { UserRejectedRequestError } from 'viem'
import {
  PERMIT2_EXPECTED_FLOW_ERROR_MESSAGES,
  PERMIT2_FLOW_PRECONDITION_MESSAGES,
  PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE,
  getPermit2FlowErrorMessageOnly,
  getPermit2FlowUserFacingMessage,
  isExpectedPermit2FlowBusinessError,
  isWalletRequestPendingError,
  isUserRejectedWalletError,
} from 'utils/permit2FlowErrors'

describe('permit2FlowErrors', () => {
  describe('isUserRejectedWalletError', () => {
    it('should return true for viem UserRejectedRequestError', () => {
      const err = new UserRejectedRequestError(new Error('provider'))
      expect(isUserRejectedWalletError(err)).toBe(true)
    })

    it('should return true for EIP-1193 code 4001', () => {
      expect(isUserRejectedWalletError({ code: 4001, message: 'rejected' })).toBe(true)
    })

    it('should return true for common MetaMask / WalletConnect English messages', () => {
      expect(isUserRejectedWalletError(new Error('User rejected the request.'))).toBe(true)
      expect(
        isUserRejectedWalletError(new Error('MetaMask Tx Signature: User denied message signature.')),
      ).toBe(true)
    })

    it('should return true for USER_REJECTED style test / SDK messages', () => {
      expect(isUserRejectedWalletError(new Error('USER_REJECTED'))).toBe(true)
    })

    it('should return false for unrelated errors', () => {
      expect(isUserRejectedWalletError(new Error('INSUFFICIENT_FUNDS'))).toBe(false)
      expect(isUserRejectedWalletError(new Error('network error'))).toBe(false)
      expect(isUserRejectedWalletError(null)).toBe(false)
    })
  })

  describe('isExpectedPermit2FlowBusinessError', () => {
    it('should match every PERMIT2_FLOW_PRECONDITION_MESSAGES value', () => {
      for (const msg of Object.values(PERMIT2_FLOW_PRECONDITION_MESSAGES)) {
        expect(isExpectedPermit2FlowBusinessError(new Error(msg))).toBe(true)
      }
      expect(PERMIT2_EXPECTED_FLOW_ERROR_MESSAGES.size).toBe(
        Object.keys(PERMIT2_FLOW_PRECONDITION_MESSAGES).length,
      )
    })

    it('should return false for other errors', () => {
      expect(isExpectedPermit2FlowBusinessError(new Error('USER_REJECTED'))).toBe(false)
      expect(isExpectedPermit2FlowBusinessError(new Error('network'))).toBe(false)
    })
  })

  describe('isWalletRequestPendingError', () => {
    it('should return true for MetaMask pending request code -32002', () => {
      expect(isWalletRequestPendingError({ code: -32002, message: 'already pending' })).toBe(true)
    })

    it('should return false for unrelated errors', () => {
      expect(isWalletRequestPendingError({ code: 4001 })).toBe(false)
      expect(isWalletRequestPendingError(new Error('network error'))).toBe(false)
    })
  })

  describe('getPermit2FlowErrorMessageOnly', () => {
    it('should return Error.message when present', () => {
      expect(getPermit2FlowErrorMessageOnly(new Error('x'))).toBe('x')
    })

    it('should stringify non-Error', () => {
      expect(getPermit2FlowErrorMessageOnly(404)).toBe('404')
    })
  })

  describe('getPermit2FlowUserFacingMessage', () => {
    it('should return product copy for user rejection', () => {
      expect(getPermit2FlowUserFacingMessage(new Error('USER_REJECTED'))).toBe(
        PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE,
      )
    })

    it('should return original message for other errors', () => {
      expect(
        getPermit2FlowUserFacingMessage(
          new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN),
        ),
      ).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN)
    })

    it('should return pending-request copy for -32002', () => {
      expect(getPermit2FlowUserFacingMessage({ code: -32002, message: 'already pending' })).toBe(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_REQUEST_PENDING,
      )
    })

    it('should return generic fallback for non-Error', () => {
      expect(getPermit2FlowUserFacingMessage(undefined)).toBe('未知错误')
    })
  })
})
