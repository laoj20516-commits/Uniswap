import {
  getInjectedWalletLifecycleMessage,
  isInjectedWalletReconnectNoise,
  isMetaMaskExtensionUnavailableMessage,
} from 'utils/injectedWalletLifecycleErrors'

describe('injectedWalletLifecycleErrors', () => {
  it('should detect MetaMask extension not found messages', () => {
    expect(isMetaMaskExtensionUnavailableMessage('MetaMask extension not found')).toBe(true)
    expect(isMetaMaskExtensionUnavailableMessage('Failed to connect to MetaMask')).toBe(true)
    expect(isMetaMaskExtensionUnavailableMessage('Error restoring session i: Failed to connect to MetaMask')).toBe(
      true,
    )
  })

  it('should not classify unrelated wallet errors', () => {
    expect(isMetaMaskExtensionUnavailableMessage('User rejected')).toBe(false)
    expect(isMetaMaskExtensionUnavailableMessage('Proposal expired')).toBe(false)
  })

  it('should include Error.cause in lifecycle message', () => {
    const err = new Error('Failed to connect to MetaMask')
    err.cause = new Error('MetaMask extension not found')
    expect(getInjectedWalletLifecycleMessage(err)).toContain('extension not found')
    expect(isInjectedWalletReconnectNoise(err)).toBe(true)
  })
})
