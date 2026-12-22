import {
  getWalletConnectLifecycleMessage,
  isBenignWalletConnectLifecycleMessage,
  isWalletConnectConnectionResetMessage,
  isWalletConnectLifecycleError,
  isWalletConnectProposalExpiredMessage,
  isWalletConnectRequestExpiredMessage,
} from 'utils/walletConnectLifecycleErrors'

describe('walletConnectLifecycleErrors', () => {
  describe('isBenignWalletConnectLifecycleMessage', () => {
    it('should treat Force close delete origin as benign', () => {
      expect(
        isBenignWalletConnectLifecycleMessage('Connection is closing because of: Force close delete origin'),
      ).toBe(true)
    })

    it('should treat Proposal expired as benign', () => {
      expect(isBenignWalletConnectLifecycleMessage('Proposal expired')).toBe(true)
    })

    it('should treat Request expired as benign', () => {
      expect(isBenignWalletConnectLifecycleMessage('Request expired. Please try again.')).toBe(true)
    })

    it('should treat Connection request reset as benign', () => {
      expect(
        isBenignWalletConnectLifecycleMessage('Connection request reset. Please try again.'),
      ).toBe(true)
    })

    it('should not treat arbitrary connection closing messages as benign', () => {
      expect(
        isBenignWalletConnectLifecycleMessage('Connection is closing because of: internal error'),
      ).toBe(false)
    })
  })

  describe('getWalletConnectLifecycleMessage', () => {
    it('should join message and shortMessage on plain objects', () => {
      expect(
        getWalletConnectLifecycleMessage({
          message: 'Request expired. Please try again.',
          shortMessage: 'expired',
        }),
      ).toBe('Request expired. Please try again. | expired')
    })
  })

  describe('isWalletConnectLifecycleError', () => {
    it('should return true for Error instances with WC lifecycle copy', () => {
      expect(isWalletConnectLifecycleError(new Error('Request expired. Please try again.'))).toBe(
        true,
      )
    })
  })

  describe('granular matchers', () => {
    it('should match proposal / request / reset independently', () => {
      expect(isWalletConnectProposalExpiredMessage('Proposal expired')).toBe(true)
      expect(isWalletConnectRequestExpiredMessage('Request expired. Please try again.')).toBe(true)
      expect(isWalletConnectConnectionResetMessage('Connection request reset')).toBe(true)
    })
  })
})
