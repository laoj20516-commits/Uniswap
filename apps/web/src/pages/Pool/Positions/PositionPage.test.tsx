import PositionPageWrapper from 'pages/Pool/Positions/PositionPage'
import { Route, Routes } from 'react-router-dom'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { screen, waitFor } from 'test-utils/render'
import { FeatureFlagClient, FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

jest.setTimeout(120000)

describe('PositionPageWrapper (integration)', () => {
  it('resolves after GetPosition for an improbable v3 token id (real providers, no hook mocks)', async () => {
    await renderAndFlush(
      <Routes>
        <Route path="/positions/v3/:chainName/:tokenId" element={<PositionPageWrapper />} />
      </Routes>,
      {
        memoryRouterInitialEntries: ['/positions/v3/ethereum/999999999999999999999'],
        statsigGateValues: {
          [getFeatureFlagName(FeatureFlags.PositionPageV2, FeatureFlagClient.Web)]: true,
        },
      },
    )

    await waitFor(
      () => {
        const notFound = screen.queryByTestId(TestID.PositionPageNotFound)
        const details = screen.queryByRole('navigation', { name: 'breadcrumb-nav' })
        expect(notFound || details).toBeTruthy()
      },
      { timeout: 120000 },
    )

    expect(screen.queryByTestId(TestID.PositionPageLoading)).not.toBeInTheDocument()
  })
})
