import { checkWalletDelegation } from 'uniswap/src/data/apiClients/tradingApi/TradingApiClient'
import { createDelegationRepository } from 'state/wallets/useDelegationService'

jest.mock('uniswap/src/data/apiClients/tradingApi/TradingApiClient', () => ({
  checkWalletDelegation: jest.fn(),
}))

const mockedCheckWalletDelegation = jest.mocked(checkWalletDelegation)

describe('createDelegationRepository', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should fetch all chains through one backend check_delegation request', async () => {
    const wallet = '0x0000000000000000000000000000000000000001'
    mockedCheckWalletDelegation.mockResolvedValue({
      requestId: 'request-id',
      delegationDetails: {
        [wallet.toUpperCase()]: {
          '1': {
            isWalletDelegatedToUniswap: true,
            currentDelegationAddress: '0x00000000000000000000000000000000000000aa',
            latestDelegationAddress: '0x00000000000000000000000000000000000000aa',
          },
          // 8453 omitted to represent backend RPC unavailable.
        },
      },
    })

    const repository = createDelegationRepository()
    const result = await repository.getWalletDelegations?.({
      address: wallet,
      chainIds: [1, 8453],
    })

    expect(mockedCheckWalletDelegation).toHaveBeenCalledTimes(1)
    expect(mockedCheckWalletDelegation).toHaveBeenCalledWith({
      walletAddresses: [wallet],
      chainIds: [1, 8453],
    })
    expect(result).toEqual({
      '1': {
        isWalletDelegatedToUniswap: true,
        currentDelegationAddress: '0x00000000000000000000000000000000000000aa',
        latestDelegationAddress: '0x00000000000000000000000000000000000000aa',
      },
    })
    expect(result?.['8453']).toBeUndefined()
  })

  it('should reject malformed wallet addresses before calling the backend', async () => {
    const repository = createDelegationRepository()
    await expect(
      repository.getWalletDelegations?.({
        address: 'not-an-address',
        chainIds: [1],
      }),
    ).rejects.toThrow('Invalid address')
    expect(mockedCheckWalletDelegation).not.toHaveBeenCalled()
  })

  it('should return empty bytecode when not delegated even if latestDelegationAddress is set', async () => {
    const wallet = '0x0000000000000000000000000000000000000001'
    mockedCheckWalletDelegation.mockResolvedValue({
      requestId: 'request-id',
      delegationDetails: {
        [wallet]: {
          '1': {
            isWalletDelegatedToUniswap: false,
            currentDelegationAddress: null,
            latestDelegationAddress: '0x00000000000000000000000000000000000000aa',
          },
        },
      },
    })

    const repository = createDelegationRepository()
    await expect(
      repository.getWalletBytecode({ address: wallet, chainId: 1 }),
    ).resolves.toBe('0x')
  })
})
