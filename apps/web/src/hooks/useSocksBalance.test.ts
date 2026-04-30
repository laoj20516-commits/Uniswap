import { CurrencyAmount, SOCKS_CONTROLLER_ADDRESSES, Token } from '@uniswap/sdk-core'
import { useHasSocks } from 'hooks/useSocksBalance'
import { mocked } from 'test-utils/mocked'
import { createMockAppAccountConnected } from 'test-utils/appAccountTestDoubles'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useAccount } from 'hooks/useAccount'
import { useTokenBalance } from 'lib/hooks/useCurrencyBalance'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('lib/hooks/useCurrencyBalance', () => ({
  useTokenBalance: jest.fn(),
}))

/** Same construction as `useSocksBalance.ts` — keeps tests aligned with the hook’s token key. */
const SOCKS = new Token(
  UniverseChainId.Mainnet,
  SOCKS_CONTROLLER_ADDRESSES[UniverseChainId.Mainnet],
  0,
)

describe('useHasSocks', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return true when on Mainnet and token balance is positive', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        chainId: UniverseChainId.Mainnet,
      }),
    )

    const positive = CurrencyAmount.fromRawAmount(SOCKS, 1)
    mocked(useTokenBalance).mockReturnValue(positive)

    const { result } = await renderHookAndFlush(() => useHasSocks())

    expect(result.current).toBe(true)
    expect(useTokenBalance).toHaveBeenCalled()
  })

  it('should return false when on Mainnet and balance is zero', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        chainId: UniverseChainId.Mainnet,
      }),
    )

    const zero = CurrencyAmount.fromRawAmount(SOCKS, 0)
    mocked(useTokenBalance).mockReturnValue(zero)

    const { result } = await renderHookAndFlush(() => useHasSocks())

    expect(result.current).toBe(false)
  })

  it('should pass undefined token to useTokenBalance when not on Mainnet', async () => {
    mocked(useAccount).mockReturnValue(
      createMockAppAccountConnected({
        address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
        chainId: UniverseChainId.Optimism,
      }),
    )

    mocked(useTokenBalance).mockReturnValue(undefined)

    const { result } = await renderHookAndFlush(() => useHasSocks())

    expect(useTokenBalance).toHaveBeenCalledWith(
      '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
      undefined,
    )
    expect(result.current).toBe(false)
  })
})
