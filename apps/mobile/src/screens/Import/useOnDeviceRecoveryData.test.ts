import { act, waitFor } from '@testing-library/react-native'
import { useOnDeviceRecoveryData } from 'src/screens/Import/useOnDeviceRecoveryData'
import { renderHookWithProviders } from 'src/test/render'
import {
  Currency,
  Portfolio,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { useUnitagByAddress } from 'uniswap/src/features/unitags/hooks'
import { portfolio } from 'uniswap/src/test/fixtures'
import { amount } from 'uniswap/src/test/fixtures/gql/amounts'
import {
  SAMPLE_SEED_ADDRESS_1,
  SAMPLE_SEED_ADDRESS_3,
} from 'uniswap/src/test/fixtures/gql/assets/constants'
import { queryResolvers } from 'uniswap/src/test/utils'
import { Keyring } from 'wallet/src/features/wallet/Keyring/Keyring'

const MNEMONIC_ID = '0x82D56A352367453f74FC0dC7B071b311da373Fa6' as Address

/** Literal fixtures — defined before jest.mock hoisting can shadow barrel imports. */
const ADDRESS_BY_DERIVATION_INDEX: Record<number, string> = {
  0: '0x82D56A352367453f74FC0dC7B071b311da373Fa6',
  1: '0x55f4B664C68F398f9e81EFf63ef4444A1A184F98',
  2: '0xb398a474Eea541b8F2e1643ab2D690f0A36F5676',
}

// eslint-disable-next-line no-var -- jest.mock factory must read mutable store (mock* prefix allowed)
var mockKeyringStoredAddresses: string[] = []

jest.mock('wallet/src/features/wallet/Keyring/Keyring', () => ({
  Keyring: {
    getAddressesForStoredPrivateKeys: jest.fn(async () => [...mockKeyringStoredAddresses]),
    generateAndStorePrivateKey: jest.fn(
      async (_mnemonicId: string, index: number): Promise<string | undefined> => {
        // Do not throw for missing indices — Promise.all would reject and clear all addresses.
        return ADDRESS_BY_DERIVATION_INDEX[index]
      },
    ),
  },
}))

jest.mock('wallet/src/features/onboarding/hooks/useImportableAccounts', () => {
  const actual = jest.requireActual<
    typeof import('wallet/src/features/onboarding/hooks/useImportableAccounts')
  >('wallet/src/features/onboarding/hooks/useImportableAccounts')
  return {
    ...actual,
    useAddressesEnsNames: jest.fn(() => ({ loading: false, ensMap: {} })),
  }
})

jest.mock('uniswap/src/features/unitags/hooks', () => ({
  useUnitagByAddress: jest.fn(() => ({
    unitag: undefined,
    loading: false,
    pending: false,
    fetching: false,
  })),
}))

const mockedUseUnitagByAddress = useUnitagByAddress as jest.MockedFunction<
  typeof useUnitagByAddress
>

function stubUnitagIdle(): ReturnType<typeof useUnitagByAddress> {
  return {
    unitag: undefined,
    loading: false,
    pending: false,
    fetching: false,
  }
}

function setKeyringStoredIndices(indices: number[]): void {
  mockKeyringStoredAddresses = indices
    .map((index) => ADDRESS_BY_DERIVATION_INDEX[index])
    .filter((address): address is string => !!address)
}

function portfolioWithUsdValue(ownerAddress: Address, value: number): Portfolio {
  return portfolio({
    ownerAddress,
    tokenBalancesCount: 0,
    activitiesCount: 0,
    tokensTotalDenominatedValue: amount({ value, currency: Currency.Usd }),
  })
}

function ownerAddressesAt(
  args: Record<string, unknown>,
  index0: 0 | 1,
  index1: 0 | 1,
): [Address, Address] {
  const ownerAddresses = args.ownerAddresses as Address[]
  const first = ownerAddresses[index0]
  const second = ownerAddresses[index1]
  if (!first || !second) {
    throw new Error('expected two owner addresses in portfolios resolver args')
  }
  return [first, second]
}

async function flushPendingReactUpdates(): Promise<void> {
  await act(async () => {
    await Promise.resolve()
  })
}

describe(useOnDeviceRecoveryData, () => {
  beforeEach(() => {
    mockKeyringStoredAddresses = []
    mockedUseUnitagByAddress.mockReset()
    mockedUseUnitagByAddress.mockImplementation(() => stubUnitagIdle())
    jest.mocked(Keyring.getAddressesForStoredPrivateKeys).mockClear()
    jest.mocked(Keyring.generateAndStorePrivateKey).mockClear()
  })

  it('should return empty results when mnemonicId is undefined', async () => {
    const { result } = renderHookWithProviders(() => useOnDeviceRecoveryData(undefined))

    expect(result.current).toEqual({
      recoveryWalletInfos: [],
      significantRecoveryWalletInfos: [],
      totalBalance: undefined,
      loading: false,
    })
    expect(Keyring.getAddressesForStoredPrivateKeys).not.toHaveBeenCalled()
    await flushPendingReactUpdates()
  })

  it('should skip MultiplePortfolioBalances when no stored derived addresses match', async () => {
    setKeyringStoredIndices([])

    const portfolios = jest.fn(() => [])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(() => useOnDeviceRecoveryData(MNEMONIC_ID), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(portfolios).not.toHaveBeenCalled()
    expect(result.current.recoveryWalletInfos).toEqual([])
    expect(result.current.totalBalance).toBeUndefined()
    await flushPendingReactUpdates()
  })

  it('should load stored derived addresses and sum portfolio balances via useMultiplePortfolioBalancesQueryVariables', async () => {
    setKeyringStoredIndices([0, 2])

    const portfolios = jest.fn((_parent: unknown, args: Record<string, unknown>): Portfolio[] => {
      const [first, second] = ownerAddressesAt(args, 0, 1)
      return [portfolioWithUsdValue(first, 100), portfolioWithUsdValue(second, 50)]
    })
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(() => useOnDeviceRecoveryData(MNEMONIC_ID), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.recoveryWalletInfos).toHaveLength(2)
      expect(result.current.recoveryWalletInfos[0]?.balance).toBe(100)
      expect(result.current.recoveryWalletInfos[1]?.balance).toBe(50)
    })

    expect(portfolios).toHaveBeenCalled()
    const lastCall = portfolios.mock.calls.at(-1) as [unknown, Record<string, unknown>] | undefined
    expect(lastCall![1]).toEqual(
      expect.objectContaining({
        ownerAddresses: [SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_3],
        chains: expect.arrayContaining(['ETHEREUM']),
        valueModifiers: expect.arrayContaining([
          expect.objectContaining({ ownerAddress: SAMPLE_SEED_ADDRESS_1 }),
          expect.objectContaining({ ownerAddress: SAMPLE_SEED_ADDRESS_3 }),
        ]),
      }),
    )

    expect(result.current.recoveryWalletInfos).toEqual([
      {
        address: SAMPLE_SEED_ADDRESS_1,
        derivationIndex: 0,
        balance: 100,
        ensName: undefined,
        unitag: undefined,
      },
      {
        address: SAMPLE_SEED_ADDRESS_3,
        derivationIndex: 2,
        balance: 50,
        ensName: undefined,
        unitag: undefined,
      },
    ])
    expect(result.current.significantRecoveryWalletInfos).toEqual(
      result.current.recoveryWalletInfos,
    )
    expect(result.current.totalBalance).toBe(150)
    await flushPendingReactUpdates()
  })

  it('should include wallets with zero balance when a unitag is present', async () => {
    setKeyringStoredIndices([0])

    mockedUseUnitagByAddress.mockImplementation(
      (address?: Address): ReturnType<typeof useUnitagByAddress> => {
        if (address === SAMPLE_SEED_ADDRESS_1) {
          return {
            unitag: { username: 'alice' } as NonNullable<
              ReturnType<typeof useUnitagByAddress>['unitag']
            >,
            loading: false,
            pending: false,
            fetching: false,
          }
        }
        return stubUnitagIdle()
      },
    )

    const portfolios = jest.fn(() => [portfolioWithUsdValue(SAMPLE_SEED_ADDRESS_1 as Address, 0)])
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(() => useOnDeviceRecoveryData(MNEMONIC_ID), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.recoveryWalletInfos).toHaveLength(1)
      expect(result.current.recoveryWalletInfos[0]?.balance).toBe(0)
    })

    expect(result.current.recoveryWalletInfos[0]).toEqual(
      expect.objectContaining({ balance: 0, unitag: 'alice' }),
    )
    expect(result.current.significantRecoveryWalletInfos).toHaveLength(1)
    await flushPendingReactUpdates()
  })

  it('should exclude zero-balance wallets without ens or unitag from significantRecoveryWalletInfos', async () => {
    setKeyringStoredIndices([0, 1])

    const portfolios = jest.fn((_parent: unknown, args: Record<string, unknown>): Portfolio[] => {
      const ownerAddresses = args.ownerAddresses as Address[]
      return ownerAddresses.map((ownerAddress) => portfolioWithUsdValue(ownerAddress, 0))
    })
    const { resolvers } = queryResolvers({ portfolios })
    const { result } = renderHookWithProviders(() => useOnDeviceRecoveryData(MNEMONIC_ID), {
      resolvers,
    })

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
      expect(result.current.recoveryWalletInfos).toHaveLength(2)
      expect(result.current.recoveryWalletInfos.every((info) => info.balance === 0)).toBe(true)
    })

    expect(result.current.significantRecoveryWalletInfos).toEqual([])
    expect(result.current.totalBalance).toBe(0)
    await flushPendingReactUpdates()
  })
})
