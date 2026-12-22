import { Banners } from 'components/Banner/shared/Banners'
import { getOutageBannerSessionStorageKey } from 'components/Banner/Outage/OutageBanner'
import { outageBannerCloseTestIds } from 'components/Banner/Outage/outageBannerTestIds'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { manualChainOutageAtom, type ChainOutageData } from 'featureFlags/flags/outageBanner'
import { Provider as JotaiProvider, createStore } from 'jotai'
import store from 'state'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  FeatureFlagClient,
  FeatureFlags,
  getFeatureFlagName,
} from 'uniswap/src/features/gating/flags'
import { setIsTestnetModeEnabled } from 'uniswap/src/features/settings/slice'

const MONAD_DOWN_GATE = getFeatureFlagName(FeatureFlags.MonadDown, FeatureFlagClient.Web)
const LP_INCENTIVES_GATE = getFeatureFlagName(FeatureFlags.LpIncentives, FeatureFlagClient.Web)
const LP_INCENTIVE_BANNER_STORAGE_KEY = 'lpIncentiveHidden'

type RenderBannersOptions = {
  path?: string
  statsigGateValues?: Record<string, boolean>
  manualOutage?: ChainOutageData
  testnetMode?: boolean
}

/**
 * Seeds the same Redux `userSettings.isTestnetModeEnabled` path that
 * {@link TestnetsToggle} / `useEnabledChains` use in production.
 * Dispatch only while no tree is mounted (before render / in beforeEach after RTL cleanup)
 * so TokenBalancesProvider does not update outside `act`.
 */
async function renderBanners({
  path = '/swap',
  statsigGateValues,
  manualOutage,
  testnetMode = false,
}: RenderBannersOptions = {}) {
  store.dispatch(setIsTestnetModeEnabled(testnetMode))

  const jotaiStore = createStore()
  if (manualOutage) {
    jotaiStore.set(manualChainOutageAtom, manualOutage)
  }

  return renderAndFlush(
    <JotaiProvider store={jotaiStore}>
      <Banners />
    </JotaiProvider>,
    {
      memoryRouterInitialEntries: [path],
      statsigGateValues,
    },
  )
}

describe('Banners', () => {
  beforeEach(() => {
    // Runs after RTL unmount of the previous tree — same pattern as RouterPreferenceSettings.
    store.dispatch(setIsTestnetModeEnabled(false))
    sessionStorage.clear()
    localStorage.removeItem(LP_INCENTIVE_BANNER_STORAGE_KEY)
  })

  it('renders nothing when no outage atom, monad gate, or LP incentives gate is active', async () => {
    await renderBanners({ path: '/explore' })

    expect(screen.queryByTestId(outageBannerCloseTestIds.monad.legacy)).toBeNull()
    expect(screen.queryByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeNull()
    expect(screen.queryByText(/UNI rewards are here/i)).toBeNull()
  })

  describe('MonadOutageBanner', () => {
    it('renders when monad_down is on and testnet mode is enabled', async () => {
      await renderBanners({
        path: '/swap',
        testnetMode: true,
        statsigGateValues: { [MONAD_DOWN_GATE]: true },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.monad.legacy)).toBeVisible()
      expect(screen.getByText(/Monad temporarily paused/i)).toBeVisible()
    })

    it('does not render when monad_down is on but testnet mode is off', async () => {
      await renderBanners({
        path: '/swap',
        testnetMode: false,
        statsigGateValues: { [MONAD_DOWN_GATE]: true },
      })

      expect(screen.queryByTestId(outageBannerCloseTestIds.monad.legacy)).toBeNull()
      expect(screen.queryByText(/Monad temporarily paused/i)).toBeNull()
    })

    it('takes precedence over manual OutageBanner and LP incentive banner', async () => {
      await renderBanners({
        path: '/explore',
        testnetMode: true,
        manualOutage: { chainId: UniverseChainId.Mainnet },
        statsigGateValues: {
          [MONAD_DOWN_GATE]: true,
          [LP_INCENTIVES_GATE]: true,
        },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.monad.legacy)).toBeVisible()
      expect(screen.queryByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeNull()
      expect(screen.queryByText(/UNI rewards are here/i)).toBeNull()
    })
  })

  describe('OutageBanner', () => {
    it('renders on explore when manual outage matches page chain (Mainnet default)', async () => {
      await renderBanners({
        path: '/explore',
        manualOutage: { chainId: UniverseChainId.Mainnet },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeVisible()
      expect(screen.getByText(/Data will be back soon/i)).toBeVisible()
      expect(screen.getByText(/Ethereum data is unavailable right now/i)).toBeVisible()
    })

    it('renders on tokens page when pathname chain matches outage chain', async () => {
      await renderBanners({
        path: '/tokens/arbitrum',
        manualOutage: { chainId: UniverseChainId.ArbitrumOne },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeVisible()
      expect(screen.getByText(/Arbitrum data is unavailable right now/i)).toBeVisible()
    })

    it('renders on token details when path includes NATIVE', async () => {
      await renderBanners({
        path: '/explore/tokens/ethereum/NATIVE',
        manualOutage: { chainId: UniverseChainId.Mainnet },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeVisible()
    })

    it('renders on pool details when path includes a pool address', async () => {
      await renderBanners({
        path: '/explore/pools/ethereum/0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
        manualOutage: { chainId: UniverseChainId.Mainnet },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeVisible()
    })

    it('passes ProtocolVersion into outage copy when set on the atom', async () => {
      await renderBanners({
        path: '/explore',
        manualOutage: { chainId: UniverseChainId.Mainnet, version: ProtocolVersion.V2 },
      })

      expect(screen.getByText(/v2 data will be back soon/i)).toBeVisible()
      expect(screen.getByText(/Ethereum v2 data is unavailable right now/i)).toBeVisible()
    })

    it('does not render on swap even when manual outage matches Mainnet', async () => {
      await renderBanners({
        path: '/swap',
        manualOutage: { chainId: UniverseChainId.Mainnet },
      })

      expect(screen.queryByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeNull()
    })

    it('does not render when sessionStorage dismiss key is set for the page chain', async () => {
      sessionStorage.setItem(getOutageBannerSessionStorageKey(UniverseChainId.Mainnet), 'true')

      await renderBanners({
        path: '/explore',
        manualOutage: { chainId: UniverseChainId.Mainnet },
      })

      expect(screen.queryByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeNull()
    })

    it('does not render when manual outage chain does not match the page chain', async () => {
      await renderBanners({
        path: '/tokens/ethereum',
        manualOutage: { chainId: UniverseChainId.ArbitrumOne },
      })

      expect(screen.queryByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeNull()
    })

    it('takes precedence over LP incentive banner', async () => {
      await renderBanners({
        path: '/explore',
        manualOutage: { chainId: UniverseChainId.Mainnet },
        statsigGateValues: { [LP_INCENTIVES_GATE]: true },
      })

      expect(screen.getByTestId(outageBannerCloseTestIds.uniswap.legacy)).toBeVisible()
      expect(screen.queryByText(/UNI rewards are here/i)).toBeNull()
    })
  })

  describe('LPIncentiveAnnouncementBanner', () => {
    it('renders when lp_incentives is on and the banner has not been dismissed', async () => {
      await renderBanners({
        path: '/swap',
        statsigGateValues: { [LP_INCENTIVES_GATE]: true },
      })

      await waitFor(() => {
        expect(screen.getByText(/UNI rewards are here/i)).toBeVisible()
      })
      expect(
        screen.getByText(/Earn UNI rewards by providing liquidity to eligible pools/i),
      ).toBeVisible()
    })

    it('does not render when the banner was previously dismissed in localStorage', async () => {
      localStorage.setItem(LP_INCENTIVE_BANNER_STORAGE_KEY, 'true')

      await renderBanners({
        path: '/swap',
        statsigGateValues: { [LP_INCENTIVES_GATE]: true },
      })

      await waitFor(() => {
        expect(screen.queryByText(/UNI rewards are here/i)).toBeNull()
      })
      expect(screen.queryByText(/Earn UNI rewards by providing liquidity/i)).toBeNull()
    })
  })
})
