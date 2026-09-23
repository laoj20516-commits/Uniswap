import { DelegatedResult } from 'uniswap/src/features/smartWallet/delegation/delegation'
import { createHasMismatchUtil } from 'uniswap/src/features/smartWallet/mismatch/mismatch'

describe('createHasMismatchUtil', () => {
  const mockAddress = '0xMockAddress' as Address
  const mockDelegatedAddress = '0xDelegatedAddress' as Address

  test.each([
    {
      name: 'returns false when atomic batching is supported and address is delegated',
      isDelegated: true,
      isAtomicSupported: true,
      expected: false,
    },
    {
      name: 'returns false when atomic batching is supported and address is not delegated',
      isDelegated: false,
      isAtomicSupported: true,
      expected: false,
    },
    {
      name: 'returns false when atomic batching is not supported and address is not delegated',
      isDelegated: false,
      isAtomicSupported: false,
      expected: false,
    },
    {
      name: 'returns true when atomic batching is not supported but address is delegated (the mismatch case)',
      isDelegated: true,
      isAtomicSupported: false,
      expected: true,
    },
  ])('$name', async ({ isDelegated, isAtomicSupported, expected }) => {
    const mockOnMismatchDetected = jest.fn()
    const hasMismatch = createHasMismatchUtil({
      delegationService: {
        getIsAddressDelegated: async (): Promise<DelegatedResult> =>
          ({
            isDelegated,
            delegatedAddress: isDelegated ? mockDelegatedAddress : null,
          }) as DelegatedResult,
        getAddressDelegations: async () => ({
          '1': {
            isDelegated,
            delegatedAddress: isDelegated ? mockDelegatedAddress : null,
          } as DelegatedResult,
        }),
      },
      getIsAtomicBatchingSupported: async (): Promise<boolean> => isAtomicSupported,
      onMismatchDetected: mockOnMismatchDetected,
    })

    expect(await hasMismatch({ address: mockAddress, chainIds: [1] })).toEqual({
      '1': expected,
    })

    if (expected) {
      expect(mockOnMismatchDetected).toHaveBeenCalledWith({
        chainId: 1,
        isDelegated,
        delegatedAddress: mockDelegatedAddress,
      })
    } else {
      expect(mockOnMismatchDetected).not.toHaveBeenCalled()
    }
  })

  it('should resolve multiple chains through one bulk delegation lookup', async () => {
    const getAddressDelegations = jest.fn(async () => ({
      '1': { isDelegated: true, delegatedAddress: mockDelegatedAddress } as DelegatedResult,
      '8453': { isDelegated: false, delegatedAddress: null } as DelegatedResult,
    }))
    const getIsAtomicBatchingSupported = jest.fn(async ({ chainId }: { chainId: number }) =>
      chainId === 1 ? false : true,
    )
    const hasMismatch = createHasMismatchUtil({
      delegationService: {
        getIsAddressDelegated: async () => ({ isDelegated: false, delegatedAddress: null }),
        getAddressDelegations,
      },
      getIsAtomicBatchingSupported,
    })

    await expect(
      hasMismatch({ address: mockAddress, chainIds: [1, 8453] }),
    ).resolves.toEqual({
      '1': true,
      '8453': false,
    })
    expect(getAddressDelegations).toHaveBeenCalledTimes(1)
    expect(getAddressDelegations).toHaveBeenCalledWith({
      address: mockAddress,
      chainIds: [1, 8453],
    })
  })

  describe('shouldTreatAsMismatch', () => {
    const createUtil = (input: {
      isDelegated: boolean
      shouldTreatAsMismatch: (delegatedAddress: Address) => boolean
      onMismatchDetected: () => void
    }): ReturnType<typeof createHasMismatchUtil> =>
      createHasMismatchUtil({
        delegationService: {
          getIsAddressDelegated: async (): Promise<DelegatedResult> =>
            ({
              isDelegated: input.isDelegated,
              delegatedAddress: input.isDelegated ? mockDelegatedAddress : null,
            }) as DelegatedResult,
          getAddressDelegations: async () => ({
            '1': {
              isDelegated: input.isDelegated,
              delegatedAddress: input.isDelegated ? mockDelegatedAddress : null,
            } as DelegatedResult,
          }),
        },
        getIsAtomicBatchingSupported: async (): Promise<boolean> => false,
        onMismatchDetected: input.onMismatchDetected,
        shouldTreatAsMismatch: input.shouldTreatAsMismatch,
      })

    it('should surface the mismatch when the predicate accepts the delegate', async () => {
      const shouldTreatAsMismatch = jest.fn().mockReturnValue(true)
      const hasMismatch = createUtil({
        isDelegated: true,
        shouldTreatAsMismatch,
        onMismatchDetected: jest.fn(),
      })

      const result = await hasMismatch({ address: mockAddress, chainIds: [1] })

      expect(result['1']).toBe(true)
      expect(shouldTreatAsMismatch).toHaveBeenCalledWith(mockDelegatedAddress)
    })

    it('should suppress the mismatch when the predicate rejects the delegate but still report detection', async () => {
      const mockOnMismatchDetected = jest.fn()
      const hasMismatch = createUtil({
        isDelegated: true,
        shouldTreatAsMismatch: () => false,
        onMismatchDetected: mockOnMismatchDetected,
      })

      const result = await hasMismatch({ address: mockAddress, chainIds: [1] })

      expect(result['1']).toBe(false)
      expect(mockOnMismatchDetected).toHaveBeenCalledWith({
        chainId: 1,
        isDelegated: true,
        delegatedAddress: mockDelegatedAddress,
      })
    })

    it('should not call the predicate when there is no mismatch', async () => {
      const shouldTreatAsMismatch = jest.fn()
      const hasMismatch = createUtil({
        isDelegated: false,
        shouldTreatAsMismatch,
        onMismatchDetected: jest.fn(),
      })

      const result = await hasMismatch({ address: mockAddress, chainIds: [1] })

      expect(result['1']).toBe(false)
      expect(shouldTreatAsMismatch).not.toHaveBeenCalled()
    })

    it('should fail closed when the delegate address is unresolved', async () => {
      const shouldTreatAsMismatch = jest.fn().mockReturnValue(true)
      const hasMismatch = createHasMismatchUtil({
        delegationService: {
          getIsAddressDelegated: async (): Promise<DelegatedResult> =>
            ({ isDelegated: true, delegatedAddress: null }) as unknown as DelegatedResult,
          getAddressDelegations: async () => ({
            '1': { isDelegated: true, delegatedAddress: null } as unknown as DelegatedResult,
          }),
        },
        getIsAtomicBatchingSupported: async (): Promise<boolean> => false,
        shouldTreatAsMismatch,
      })

      const result = await hasMismatch({ address: mockAddress, chainIds: [1] })

      expect(result['1']).toBe(false)
      expect(shouldTreatAsMismatch).not.toHaveBeenCalled()
    })

    it('should not surface mismatch when only latestDelegationAddress is set (not on-chain)', async () => {
      const hasMismatch = createHasMismatchUtil({
        delegationService: {
          getIsAddressDelegated: async () => ({ isDelegated: false, delegatedAddress: null }),
          getAddressDelegations: async () => ({
            '1': { isDelegated: false, delegatedAddress: null },
          }),
        },
        getIsAtomicBatchingSupported: async () => false,
        shouldTreatAsMismatch: () => true,
      })
      await expect(hasMismatch({ address: mockAddress, chainIds: [1] })).resolves.toEqual({
        '1': false,
      })
    })
  })
})
