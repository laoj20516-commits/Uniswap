import {
  markInjectedConnectEnded,
  markInjectedConnectStarted,
  resetInjectedConnectorInitPolicyForTests,
  shouldProbeInjectedConnectorOnMount,
} from 'connection/injectedConnectorInitPolicy'

jest.mock('connection/walletSessionCleanup', () => ({
  wagmiStoreHasInjectedConnection: jest.fn(() => false),
}))

describe('injectedConnectorInitPolicy', () => {
  beforeEach(() => {
    resetInjectedConnectorInitPolicyForTests()
    const { wagmiStoreHasInjectedConnection } = jest.requireMock('connection/walletSessionCleanup')
    wagmiStoreHasInjectedConnection.mockReturnValue(false)
  })

  it('should not probe injected connector on cold load without persisted session', () => {
    expect(shouldProbeInjectedConnectorOnMount()).toBe(false)
  })

  it('should probe while user-initiated injected connect is in flight', () => {
    markInjectedConnectStarted()
    expect(shouldProbeInjectedConnectorOnMount()).toBe(true)
    markInjectedConnectEnded()
    expect(shouldProbeInjectedConnectorOnMount()).toBe(false)
  })

  it('should probe when wagmi.store has a persisted injected session', () => {
    const { wagmiStoreHasInjectedConnection } = jest.requireMock('connection/walletSessionCleanup')
    wagmiStoreHasInjectedConnection.mockReturnValue(true)
    expect(shouldProbeInjectedConnectorOnMount()).toBe(true)
  })
})
