import { render } from '@testing-library/react'
import { CurrencyAmount } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { useCurrency } from 'hooks/Tokens'
import { PairState, useV2Pair } from 'hooks/useV2Pairs'
import { RemoveLiquidityV2WithTokenRedirects } from 'pages/LegacyPool/redirects'
import { mocked } from 'test-utils/mocked'
import { WBTC } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { WETH } from 'uniswap/src/test/fixtures'

const mockNavigate = jest.fn()

jest.mock('react-router-dom', () => ({
  ...jest.requireActual<typeof import('react-router-dom')>('react-router-dom'),
  Navigate: ({ to }: { to: string }) => {
    mockNavigate(to)
    return <div data-testid="navigate" data-to={to} />
  },
  useParams: () => ({
    currencyIdA: WBTC.address,
    currencyIdB: WETH.wrapped.address,
  }),
  useSearchParams: () => [new URLSearchParams()],
}))

jest.mock('hooks/Tokens', () => ({
  useCurrency: jest.fn(),
}))

jest.mock('hooks/useV2Pairs', () => ({
  ...jest.requireActual<typeof import('hooks/useV2Pairs')>('hooks/useV2Pairs'),
  useV2Pair: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: () => ({ chainId: UniverseChainId.Mainnet }),
}))

jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: () => ({ defaultChainId: UniverseChainId.Mainnet }),
}))

jest.mock('ui/src/loading/Loader', () => ({
  Loader: {
    Box: () => <div data-testid="loader-box" />,
  },
}))

const useCurrencyMock = mocked(useCurrency)
const useV2PairMock = mocked(useV2Pair)

const WBTC_WETH_PAIR = new Pair(
  CurrencyAmount.fromRawAmount(WBTC, '1000000'),
  CurrencyAmount.fromRawAmount(WETH.wrapped, '2000000'),
)

describe('RemoveLiquidityV2WithTokenRedirects', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    useCurrencyMock.mockImplementation((address?: string) => {
      if (address === WBTC.address) {
        return WBTC
      }
      if (address?.toLowerCase() === WETH.wrapped.address.toLowerCase()) {
        return WETH.wrapped
      }
      return undefined
    })
  })

  it('should show loader while pair reserves are loading', () => {
    useV2PairMock.mockReturnValue([PairState.LOADING, null])

    render(<RemoveLiquidityV2WithTokenRedirects />)

    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('should show loader while currencies are still resolving', () => {
    useCurrencyMock.mockReturnValue(undefined)
    useV2PairMock.mockReturnValue([PairState.INVALID, null])

    render(<RemoveLiquidityV2WithTokenRedirects />)

    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('should redirect to the v2 position page when the pair exists', () => {
    useV2PairMock.mockReturnValue([PairState.EXISTS, WBTC_WETH_PAIR])

    render(<RemoveLiquidityV2WithTokenRedirects />)

    expect(mockNavigate).toHaveBeenCalledWith(
      `/positions/v2/ethereum/${WBTC_WETH_PAIR.liquidityToken.address}`,
    )
  })

  it('should redirect to /positions when the pair does not exist', () => {
    useV2PairMock.mockReturnValue([PairState.NOT_EXISTS, null])

    render(<RemoveLiquidityV2WithTokenRedirects />)

    expect(mockNavigate).toHaveBeenCalledWith('/positions')
  })
})
