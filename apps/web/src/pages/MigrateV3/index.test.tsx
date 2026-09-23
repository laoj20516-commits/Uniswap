import { parseRestPosition } from 'components/Liquidity/utils'
import MigrateV3 from 'pages/MigrateV3'
import { Route, Routes } from 'react-router-dom'
import { createV2PositionInfo } from 'test-utils/pools/positionInfoFixtures'
import {
  createMockGetPositionQueryError,
  createMockGetPositionQueryLoading,
  createMockGetPositionQuerySuccess,
  createMockGetPositionQueryWithPosition,
} from 'test-utils/getPositionQueryTestDoubles'
import { mocked } from 'test-utils/mocked'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen } from 'test-utils/render'
import { useGetPositionQuery } from 'uniswap/src/data/rest/getPosition'

jest.mock('uniswap/src/data/rest/getPosition', () => ({
  useGetPositionQuery: jest.fn(),
}))

jest.mock('components/Liquidity/utils', () => {
  const actual = jest.requireActual<typeof import('components/Liquidity/utils')>(
    'components/Liquidity/utils',
  )
  return {
    ...actual,
    parseRestPosition: jest.fn(),
  }
})

const mockUseGetPositionQuery = mocked(useGetPositionQuery)
const mockParseRestPosition = mocked(parseRestPosition)

function renderMigrateV3Page() {
  return renderAndFlush(
    <Routes>
      <Route path="/migrate/v3/:chainName/:tokenId" element={<MigrateV3 />} />
    </Routes>,
    {
      memoryRouterInitialEntries: ['/migrate/v3/ethereum/1'],
    },
  )
}

describe('MigrateV3 page states', () => {
  beforeEach(() => {
    mockUseGetPositionQuery.mockReset()
    mockParseRestPosition.mockImplementation(
      jest.requireActual<typeof import('components/Liquidity/utils')>('components/Liquidity/utils')
        .parseRestPosition,
    )
  })

  it('should show loading rows while the position query is loading', async () => {
    mockUseGetPositionQuery.mockReturnValue(createMockGetPositionQueryLoading())

    await renderMigrateV3Page()

    expect(screen.getByTestId('migrate-v3-page-loading')).toBeInTheDocument()
  })

  it('should show not found when the position is missing', async () => {
    mockUseGetPositionQuery.mockReturnValue(createMockGetPositionQuerySuccess())

    await renderMigrateV3Page()

    expect(screen.getByTestId('migrate-v3-page-not-found')).toBeInTheDocument()
    expect(screen.getByText('Position not found')).toBeInTheDocument()
  })

  it('should show unsupported version when the position is not v3', async () => {
    mockUseGetPositionQuery.mockReturnValue(createMockGetPositionQueryWithPosition())
    mockParseRestPosition.mockReturnValue(createV2PositionInfo())

    await renderMigrateV3Page()

    expect(screen.getByTestId('migrate-v3-page-unsupported-version')).toBeInTheDocument()
    expect(screen.getByText('This position cannot be migrated here')).toBeInTheDocument()
    expect(screen.getByText(/v2 position/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'View position' })).toBeInTheDocument()
  })

  it('should show error callout when the position query fails', async () => {
    mockUseGetPositionQuery.mockReturnValue(createMockGetPositionQueryError())

    await renderMigrateV3Page()

    expect(screen.getByTestId('migrate-v3-page-error')).toBeInTheDocument()
  })
})
