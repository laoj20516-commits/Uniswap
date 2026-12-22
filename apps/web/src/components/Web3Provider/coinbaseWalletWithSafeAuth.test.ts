import { coinbaseWalletWithSafeAuth } from 'components/Web3Provider/coinbaseWalletWithSafeAuth'

const coinbaseWalletMock = jest.fn()

jest.mock('wagmi/connectors', () => ({
  coinbaseWallet: (...args: unknown[]) => coinbaseWalletMock(...args),
}))

describe('coinbaseWalletWithSafeAuth', () => {
  beforeEach(() => {
    coinbaseWalletMock.mockReset()
  })

  it('returns false when coinbase isAuthorized throws code 4100', async () => {
    coinbaseWalletMock.mockReturnValue(() => ({
      id: 'coinbaseWallet',
      name: 'Coinbase Wallet',
      type: 'coinbaseWallet',
      connect: jest.fn(),
      disconnect: jest.fn(),
      getAccounts: jest.fn(),
      getChainId: jest.fn(),
      getProvider: jest.fn(),
      isAuthorized: jest.fn().mockRejectedValue({
        code: 4100,
        message: "Must call 'eth_requestAccounts' before other methods",
      }),
      onAccountsChanged: jest.fn(),
      onChainChanged: jest.fn(),
      onDisconnect: jest.fn(),
    }))

    const connectorFactory = coinbaseWalletWithSafeAuth({ appName: 'Uniswap' } as any)
    const wrappedConnector = connectorFactory({} as any)

    await expect(wrappedConnector.isAuthorized()).resolves.toBe(false)
  })

  it('rethrows non-4100 authorization failures', async () => {
    coinbaseWalletMock.mockReturnValue(() => ({
      id: 'coinbaseWallet',
      name: 'Coinbase Wallet',
      type: 'coinbaseWallet',
      connect: jest.fn(),
      disconnect: jest.fn(),
      getAccounts: jest.fn(),
      getChainId: jest.fn(),
      getProvider: jest.fn(),
      isAuthorized: jest.fn().mockRejectedValue(new Error('network down')),
      onAccountsChanged: jest.fn(),
      onChainChanged: jest.fn(),
      onDisconnect: jest.fn(),
    }))

    const connectorFactory = coinbaseWalletWithSafeAuth({ appName: 'Uniswap' } as any)
    const wrappedConnector = connectorFactory({} as any)

    await expect(wrappedConnector.isAuthorized()).rejects.toThrow('network down')
  })

  it('returns empty accounts when coinbase getAccounts throws 4100', async () => {
    coinbaseWalletMock.mockReturnValue(() => ({
      id: 'coinbaseWallet',
      name: 'Coinbase Wallet',
      type: 'coinbaseWallet',
      connect: jest.fn(),
      disconnect: jest.fn(),
      getAccounts: jest.fn().mockRejectedValue({
        code: 4100,
        message: "Must call 'eth_requestAccounts' before other methods",
      }),
      getChainId: jest.fn(),
      getProvider: jest.fn(),
      isAuthorized: jest.fn(),
      onAccountsChanged: jest.fn(),
      onChainChanged: jest.fn(),
      onDisconnect: jest.fn(),
    }))

    const connectorFactory = coinbaseWalletWithSafeAuth({ appName: 'Uniswap' } as any)
    const wrappedConnector = connectorFactory({} as any)

    await expect(wrappedConnector.getAccounts()).resolves.toEqual([])
  })
})

