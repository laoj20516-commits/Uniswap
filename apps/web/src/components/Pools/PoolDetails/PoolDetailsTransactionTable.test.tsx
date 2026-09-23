import { ApolloError } from '@apollo/client'
import { PoolDetailsTransactionsTable } from 'components/Pools/PoolDetails/PoolDetailsTransactionsTable'
import { useAbbreviatedTimeString } from 'components/Table/utils'
import {
  PoolTableTransactionType,
  usePoolTransactions,
} from 'graphql/data/pools/usePoolTransactions'
import Router from 'react-router-dom'
import { mocked } from 'test-utils/mocked'
import { usdcWethPoolAddress, validParams } from 'test-utils/pools/fixtures'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen } from 'test-utils/render'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('graphql/data/pools/usePoolTransactions', () => ({
  ...jest.requireActual<typeof import('graphql/data/pools/usePoolTransactions')>(
    'graphql/data/pools/usePoolTransactions',
  ),
  usePoolTransactions: jest.fn(),
}))
jest.mock('components/Table/utils', () => ({
  useAbbreviatedTimeString: jest.fn(),
  getCommonPinningStyles: jest.fn(),
}))
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: jest.fn(),
}))

describe('PoolDetailsTransactionsTable', () => {
  beforeEach(() => {
    jest.spyOn(Router, 'useParams').mockReturnValue(validParams)
  })

  it('renders loading state', async () => {
    mocked(usePoolTransactions).mockReturnValue({
      loading: true,
      error: undefined,
      transactions: [],
      loadMore: jest.fn(),
    })

    const { asFragment } = await renderAndFlush(
      <PoolDetailsTransactionsTable poolAddress={usdcWethPoolAddress} />,
    )
    expect(screen.getAllByTestId('cell-loading-bubble')).not.toBeNull()
    expect(asFragment()).toMatchSnapshot()
  })

  it('renders error state', async () => {
    mocked(usePoolTransactions).mockReturnValue({
      loading: false,
      error: new ApolloError({ errorMessage: 'error fetching data' }),
      transactions: [],
      loadMore: jest.fn(),
    })

    const { asFragment } = await renderAndFlush(
      <PoolDetailsTransactionsTable poolAddress={usdcWethPoolAddress} />,
    )
    expect(screen.getByTestId(TestID.TableErrorModal)).not.toBeNull()
    expect(asFragment()).toMatchSnapshot()
  })

  it('renders data filled state', async () => {
    const mockData = [
      {
        timestamp: 1000000,
        transaction: '0x123',
        pool: {
          token0: {
            id: 'Token0',
            symbol: 'Token0',
          },
          token1: {
            id: 'Token1',
            symbol: 'Token1',
          },
        },
        maker: '0xabc',
        amount0: 200,
        amount1: 300,
        amountUSD: 400,
        type: PoolTableTransactionType.BUY,
      },
    ]
    mocked(usePoolTransactions).mockReturnValue({
      transactions: mockData,
      loading: false,
      error: undefined,
      loadMore: jest.fn(),
    })
    mocked(useAbbreviatedTimeString).mockReturnValue('1mo ago')

    const { asFragment } = await renderAndFlush(
      <PoolDetailsTransactionsTable poolAddress={usdcWethPoolAddress} />,
    )
    expect(screen.getByTestId(TestID.PoolDetailsTransactionsTable)).not.toBeNull()
    expect(asFragment()).toMatchSnapshot()
  })
})
