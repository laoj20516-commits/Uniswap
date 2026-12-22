import 'test-utils/tokens/mocks'

import { Percent } from '@uniswap/sdk-core'
import { ExploreTopPoolTable } from 'components/Pools/PoolTable/PoolTable'
import Router from 'react-router-dom'
import { useExploreContextTopPools } from 'state/explore/topPools'
import { mocked } from 'test-utils/mocked'
import { validParams, validRestPoolToken0, validRestPoolToken1 } from 'test-utils/pools/fixtures'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen } from 'test-utils/render'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.mock('state/explore/topPools', () => ({
  ...jest.requireActual<typeof import('state/explore/topPools')>('state/explore/topPools'),
  useExploreContextTopPools: jest.fn(),
}))
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useParams: jest.fn(),
}))

describe('PoolTable', () => {
  jest.setTimeout(30_000)

  beforeEach(() => {
    jest.spyOn(Router, 'useParams').mockReturnValue(validParams)
  })

  it('renders loading state', async () => {
    mocked(useExploreContextTopPools).mockReturnValue({
      isLoading: true,
      isError: false,
      topPools: [],
      topBoostedPools: [],
    })

    await renderAndFlush(<ExploreTopPoolTable />)
    expect(screen.getAllByTestId('cell-loading-bubble').length).toBeGreaterThan(0)
  })

  it('renders error state', async () => {
    mocked(useExploreContextTopPools).mockReturnValue({
      isLoading: false,
      isError: true,
      topPools: [],
      topBoostedPools: [],
    })

    await renderAndFlush(<ExploreTopPoolTable />)
    expect(screen.getByTestId(TestID.TableErrorModal)).toBeInTheDocument()
    expect(screen.getByTestId(TestID.ExplorePoolsTable)).toBeInTheDocument()
  })

  it('renders data filled state', async () => {
    const mockData = [
      {
        id: '1',
        chain: 'mainnet',
        token0: validRestPoolToken0,
        token1: validRestPoolToken1,
        feeTier: 10000,
        hash: '0x123',
        txCount: 200,
        tvl: 300,
        volume24h: 400,
        volumeWeek: 500,
        apr: new Percent(6, 100),
        volOverTvl: 1.84,
        protocolVersion: ProtocolVersion.V3,
      },
    ]
    mocked(useExploreContextTopPools).mockReturnValue({
      topPools: mockData,
      topBoostedPools: mockData,
      isLoading: false,
      isError: false,
    })

    await renderAndFlush(<ExploreTopPoolTable />)
    expect(screen.getByTestId(TestID.ExplorePoolsTable)).toBeInTheDocument()
    expect(screen.queryByTestId('cell-loading-bubble')).not.toBeInTheDocument()
    expect(screen.queryByTestId(TestID.TableErrorModal)).not.toBeInTheDocument()
  })
})
