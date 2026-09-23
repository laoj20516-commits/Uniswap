import {
  createDelegationService,
  type DelegationRepository,
} from 'uniswap/src/features/smartWallet/delegation/delegation'

describe('createDelegationService bulk delegation lookup', () => {
  const wallet = '0x0000000000000000000000000000000000000001' as Address
  const delegate = '0x00000000000000000000000000000000000000aa' as Address

  it('should use one bulk repository lookup and preserve unavailable chains', async () => {
    const getWalletDelegations = jest.fn(async () => ({
      '1': {
        isWalletDelegatedToUniswap: true,
        currentDelegationAddress: delegate,
      },
      '8453': {
        isWalletDelegatedToUniswap: false,
        // Backend always returns latestDelegationAddress; must not be treated as current delegation.
        latestDelegationAddress: delegate,
      },
      // 42161 omitted: backend RPC unavailable.
    }))
    const getWalletBytecode = jest.fn(async () => {
      throw new Error('browser getCode must not run for bulk web lookup')
    })
    const repository: DelegationRepository = {
      getWalletBytecode,
      getWalletDelegations,
    }
    const onDelegationDetected = jest.fn()
    const serviceWithCallback = createDelegationService({
      delegationRepository: repository,
      onDelegationDetected,
    })
    const result = await serviceWithCallback.getAddressDelegations({
      address: wallet,
      chainIds: [1, 8453, 42161],
    })

    expect(getWalletDelegations).toHaveBeenCalledTimes(1)
    expect(getWalletBytecode).not.toHaveBeenCalled()
    expect(result).toEqual({
      '1': { isDelegated: true, delegatedAddress: delegate },
      '8453': { isDelegated: false, delegatedAddress: null },
    })
    expect(result['42161']).toBeUndefined()
    expect(onDelegationDetected).toHaveBeenCalledWith({
      chainId: 1,
      delegateImplementationAddress: delegate,
    })
    expect(onDelegationDetected).toHaveBeenCalledTimes(1)
  })

  it('should treat any currentDelegationAddress as delegated (not only Uniswap Calibur)', async () => {
    const metamaskDelegator = '0x63c0c19a282a1b52b07dd5a65b58948a07dae32b' as Address
    const getWalletDelegations = jest.fn(async () => ({
      '1': {
        isWalletDelegatedToUniswap: false,
        currentDelegationAddress: metamaskDelegator,
        latestDelegationAddress: delegate,
      },
    }))
    const service = createDelegationService({
      delegationRepository: {
        getWalletBytecode: async () => '0x',
        getWalletDelegations,
      },
    })
    await expect(
      service.getAddressDelegations({ address: wallet, chainIds: [1] }),
    ).resolves.toEqual({
      '1': { isDelegated: true, delegatedAddress: metamaskDelegator },
    })
  })
})
