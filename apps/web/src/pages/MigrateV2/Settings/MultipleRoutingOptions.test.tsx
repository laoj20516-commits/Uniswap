import { useAccount } from 'hooks/useAccount'
import { Provider } from 'jotai'
import MultipleRoutingOptions from 'pages/MigrateV2/Settings/MultipleRoutingOptions'
import { createMockAppAccountChainOnly } from 'test-utils/appAccountTestDoubles'
import { mocked } from 'test-utils/mocked'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { fireEvent, screen, waitFor } from 'test-utils/render'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { routePreferenceToggleTestId } from 'uniswap/src/test/fixtures/testIDs'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

describe('Multiple routing options', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue(createMockAppAccountChainOnly(UniverseChainId.Mainnet))
  })

  it('optimal routing is enabled by default', async () => {
    await renderAndFlush(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    expect(screen.getByTestId(routePreferenceToggleTestId('Optimal'))).toBeInTheDocument()
    expect(screen.queryByTestId(routePreferenceToggleTestId('v3'))).toBeFalsy()
    expect(screen.queryByTestId(routePreferenceToggleTestId('v2'))).toBeFalsy()
    expect(screen.queryByTestId(routePreferenceToggleTestId('UniswapX'))).toBeFalsy()
  })

  it('when optimal routing is toggled other toggles are enabled', async () => {
    await renderAndFlush(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    const optimalToggle = screen.getByTestId(routePreferenceToggleTestId('Optimal'))
    fireEvent.click(optimalToggle)

    await waitFor(() => {
      expect(screen.getByTestId(routePreferenceToggleTestId('v3'))).toBeInTheDocument()
      expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toBeInTheDocument()
      expect(screen.getByTestId(routePreferenceToggleTestId('UniswapX'))).toBeInTheDocument()
    })

    expect(screen.getByTestId(routePreferenceToggleTestId('Optimal'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v3'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('UniswapX'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('can only deselect one pool at a time', async () => {
    await renderAndFlush(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
      </Provider>,
    )

    const optimalToggle = screen.getByTestId(routePreferenceToggleTestId('Optimal'))
    fireEvent.click(optimalToggle)

    await waitFor(() => {
      expect(screen.getByTestId(routePreferenceToggleTestId('v3'))).toBeInTheDocument()
      expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toBeInTheDocument()
      expect(screen.getByTestId(routePreferenceToggleTestId('UniswapX'))).toBeInTheDocument()
    })

    const v3Toggle = screen.getByTestId(routePreferenceToggleTestId('v3'))
    fireEvent.click(v3Toggle)

    expect(screen.getByTestId(routePreferenceToggleTestId('Optimal'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v3'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('UniswapX'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toHaveAttribute(
      'aria-disabled',
      'true',
    )

    const uniswapXToggle = screen.getByTestId(routePreferenceToggleTestId('UniswapX'))
    fireEvent.click(uniswapXToggle)

    expect(screen.getByTestId(routePreferenceToggleTestId('Optimal'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v3'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('UniswapX'))).toHaveAttribute(
      'aria-selected',
      'false',
    )
    expect(screen.getByTestId(routePreferenceToggleTestId('v2'))).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('does not render uniswapx toggle when uniswapx is not enabled', async () => {
    await renderAndFlush(
      <Provider>
        <MultipleRoutingOptions chainId={UniverseChainId.Optimism} />
      </Provider>,
    )

    expect(screen.queryByTestId(routePreferenceToggleTestId('UniswapX'))).toBeFalsy()
  })

  describe('Statsig event logging pipeline (nock)', () => {
    let restoreNock: () => void

    beforeAll(() => {
      restoreNock = installStatsigNock({
        extraProxyOrigins: statsigNockExtraProxyOriginsFromEnv(),
      })
    })

    afterAll(() => {
      restoreNock()
    })

    it('mounts with inner StatsigTestProvider enableStatsigEventLogging and survives unmount', async () => {
      mocked(useAccount).mockReturnValue(createMockAppAccountChainOnly(UniverseChainId.Mainnet))
      const { unmount } = await renderAndFlush(
        <StatsigTestProvider enableStatsigEventLogging>
          <Provider>
            <MultipleRoutingOptions chainId={UniverseChainId.Mainnet} />
          </Provider>
        </StatsigTestProvider>,
      )
      expect(screen.getByTestId(routePreferenceToggleTestId('Optimal'))).toBeInTheDocument()
      unmount()
    })
  })
})
