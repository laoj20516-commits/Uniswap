import useMultiChainPositions from 'components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions'
import { usePoolData } from 'graphql/data/pools/usePoolData'
import PoolDetails from 'pages/PoolDetails'
import Router from 'react-router-dom'
import store from 'state'
import { mocked } from 'test-utils/mocked'
import {
  useMultiChainPositionsReturnValue,
  validParams,
  validPoolDataResponse,
} from 'test-utils/pools/fixtures'
import {
  createMockPoolDataEmpty,
  createMockPoolDataLoading,
} from 'test-utils/poolDataTestDoubles'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { dismissTokenWarning } from 'uniswap/src/features/tokens/slice/slice'

const mockNavigate = jest.fn()

jest.mock('components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: jest.fn(),
  useNavigate: () => mockNavigate,
}))

jest.mock('graphql/data/pools/usePoolData', () => {
  const originalModule = jest.requireActual('graphql/data/pools/usePoolData')
  return {
    ...originalModule,
    usePoolData: jest.fn(),
  }
})

jest.mock('uniswap/src/data/rest/getPositions', () => {
  const {
    createMockGetPositionsQueryResult,
    createMockListPositionsResponse,
  } = jest.requireActual<typeof import('test-utils/getPositionsQueryTestDoubles')>(
    'test-utils/getPositionsQueryTestDoubles',
  )
  return {
    useGetPositionsQuery: () =>
      createMockGetPositionsQueryResult({
        data: createMockListPositionsResponse([]),
        isLoading: false,
        isError: false,
      }),
  }
})

jest.mock('hooks/useColor', () => {
  const originalModule = jest.requireActual('hooks/useColor')
  return {
    ...originalModule,
    useColor: jest.fn().mockReturnValue('#FFFFFF'),
  }
})

// Chart hooks issue GraphQL/XHR under full PDP tree; these tests only assert routing and link skeletons.
jest.mock('components/Pools/PoolDetails/ChartSection', () => ({
  __esModule: true,
  default: () => null,
}))

describe('PoolDetailsPage', () => {
  beforeEach(() => {
    mockNavigate.mockClear()
    jest.spyOn(Router, 'useParams').mockReturnValue(validParams)
    mocked(usePoolData).mockReturnValue(validPoolDataResponse)
    mocked(useMultiChainPositions).mockReturnValue(useMultiChainPositionsReturnValue)
    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
          symbol: 'USDC',
          name: 'USD Coin',
          decimals: 6,
        },
      }),
    )
    store.dispatch(
      dismissTokenWarning({
        token: {
          chainId: 1,
          address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
          symbol: 'WETH',
          name: 'Wrapped Ether',
          decimals: 18,
        },
      }),
    )
  })

  it('redirects to explore when given no poolAddress', async () => {
    jest.spyOn(Router, 'useParams').mockReturnValue({ chainName: validParams.chainName })
    await renderAndFlush(<PoolDetails />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/explore/pools?type=pools&result=not-found', {
        replace: true,
      })
    })
  })

  it('redirects to explore when given no chainName', async () => {
    jest.spyOn(Router, 'useParams').mockReturnValue({ poolAddress: validParams.poolAddress })
    await renderAndFlush(<PoolDetails />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/explore/pools?type=pools&result=not-found', {
        replace: true,
      })
    })
  })

  it('redirects to explore when given invalid chainName', async () => {
    jest
      .spyOn(Router, 'useParams')
      .mockReturnValue({ poolAddress: validParams.poolAddress, chainName: 'invalid-chain' })
    await renderAndFlush(<PoolDetails />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/explore/pools?type=pools&result=not-found', {
        replace: true,
      })
    })
  })

  it('redirects to explore when no data is received from backend', async () => {
    mocked(usePoolData).mockReturnValue(createMockPoolDataEmpty())
    await renderAndFlush(<PoolDetails />)

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/explore/pools?type=pools&result=not-found', {
        replace: true,
      })
    })
  })

  it('shows link loading placeholders while data is loading', async () => {
    mocked(usePoolData).mockReturnValue(createMockPoolDataLoading())
    await renderAndFlush(<PoolDetails />)

    await waitFor(() => {
      expect(screen.getAllByTestId('pdp-links-loading-skeleton').length).toBeGreaterThan(0)
    })
  })
})
