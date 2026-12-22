import { useSortedAccountList } from 'src/app/features/accounts/useSortedAccountList'
import { act, renderHook } from 'src/test/test-utils'
import { useAccountListData } from 'wallet/src/features/accounts/useAccountListData'
import type { Address } from 'viem'

const ADDR_1 = '0x00000000000000000000000000000000000000a1' as Address
const ADDR_2 = '0x00000000000000000000000000000000000000a2' as Address
const ADDR_3 = '0x00000000000000000000000000000000000000a3' as Address

jest.mock('wallet/src/features/accounts/useAccountListData', () => ({
  useAccountListData: jest.fn(),
}))
const mockUseAccountList = useAccountListData as jest.MockedFunction<typeof useAccountListData>

describe('useSortedAccountList', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should sort addresses by balance in descending order', () => {
    mockAccountList([mockPortfolio(ADDR_1, 100), mockPortfolio(ADDR_2, 200), mockPortfolio(ADDR_3, 150)])

    const addresses = [ADDR_1, ADDR_2, ADDR_3]
    const { result } = renderHook(() => useSortedAccountList(addresses))

    expect(result.current).toEqual([
      { address: ADDR_2, balance: 200 },
      { address: ADDR_3, balance: 150 },
      { address: ADDR_1, balance: 100 },
    ])
  })

  it('should handle undefined portfolios', () => {
    mockAccountList(undefined)

    const addresses = [ADDR_1, ADDR_2]
    const { result } = renderHook(() => useSortedAccountList(addresses))

    expect(result.current).toEqual([
      { address: ADDR_1, balance: 0 },
      { address: ADDR_2, balance: 0 },
    ])
  })

  it('should use previous data during balance updates', () => {
    mockAccountList([mockPortfolio(ADDR_1, 100), mockPortfolio(ADDR_2, 200)])

    const addresses = [ADDR_1, ADDR_2]
    const { result, rerender } = renderHook((props) => useSortedAccountList(props), { initialProps: addresses })

    expect(result.current).toEqual([
      { address: ADDR_2, balance: 200 },
      { address: ADDR_1, balance: 100 },
    ])

    mockAccountList([mockPortfolio(ADDR_1, 100)], true)
    rerender([ADDR_1])

    expect(result.current).toEqual([{ address: ADDR_1, balance: 100 }])
  })

  it('should keep list order when an account is removed', async () => {
    mockAccountList([mockPortfolio(ADDR_1, 100), mockPortfolio(ADDR_2, 200), mockPortfolio(ADDR_3, 300)])

    const addresses = [ADDR_1, ADDR_2, ADDR_3]
    const { result, rerender } = renderHook((props) => useSortedAccountList(props), { initialProps: addresses })

    expect(result.current).toEqual([
      { address: ADDR_3, balance: 300 },
      { address: ADDR_2, balance: 200 },
      { address: ADDR_1, balance: 100 },
    ])

    mockAccountListUndefined()

    await act(async () => {
      rerender([ADDR_1, ADDR_2])
      await new Promise((resolve) => setTimeout(resolve, 100))
    })

    expect(result.current).toEqual([
      { address: ADDR_2, balance: 200 },
      { address: ADDR_1, balance: 100 },
    ])

    mockAccountList([mockPortfolio(ADDR_1, 100), mockPortfolio(ADDR_2, 200)])

    await act(async () => {
      rerender([ADDR_1, ADDR_2])
    })

    expect(result.current).toEqual([
      { address: ADDR_2, balance: 200 },
      { address: ADDR_1, balance: 100 },
    ])
  })
})

function mockPortfolio(
  ownerAddress: Address,
  balance: number,
): {
  id: string
  ownerAddress: Address
  tokensTotalDenominatedValue: { __typename?: 'Amount'; value: number }
} {
  return {
    id: ownerAddress,
    ownerAddress,
    tokensTotalDenominatedValue: { __typename: 'Amount', value: balance },
  }
}

function mockAccountList(portfolios: ReturnType<typeof mockPortfolio>[] | undefined, loading = false): void {
  mockUseAccountList.mockReturnValue({
    data: { portfolios },
    loading,
    networkStatus: 7,
    refetch: jest.fn(),
    startPolling: jest.fn(),
    stopPolling: jest.fn(),
  })
}

function mockAccountListUndefined(): void {
  mockUseAccountList.mockReturnValue({
    data: undefined,
    loading: true,
    networkStatus: 7,
    refetch: jest.fn(),
    startPolling: jest.fn(),
    stopPolling: jest.fn(),
  })
}
