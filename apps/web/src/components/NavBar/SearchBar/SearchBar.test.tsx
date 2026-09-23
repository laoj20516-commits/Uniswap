import { SearchBar } from 'components/NavBar/SearchBar'
import { SEARCH_BAR_VISIBLE_MIN_WIDTH_PX } from 'components/NavBar/SearchBar/useIsSearchBarVisible'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'
import { installMatchMediaQueryIncludesMock } from 'test-utils/matchMediaTestDoubles'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

describe('disable nft on searchbar', () => {
  let restoreMatchMedia: () => void

  beforeEach(() => {
    // Production: inline input at min-width 1560px
    restoreMatchMedia = installMatchMediaQueryIncludesMock(
      `${SEARCH_BAR_VISIBLE_MIN_WIDTH_PX}`,
      true,
    )
  })

  afterEach(() => {
    restoreMatchMedia()
  })

  it('should render searchbar on larger screen', async () => {
    await renderAndFlush(<SearchBar />)
    expect(screen.getByTestId(TestID.NavSearchInput)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search tokens')).toBeInTheDocument()
  })

  it('should render icon-only affordance below production search-visible width', async () => {
    restoreMatchMedia()
    restoreMatchMedia = installMatchMediaQueryIncludesMock(
      `${SEARCH_BAR_VISIBLE_MIN_WIDTH_PX}`,
      false,
    )
    await renderAndFlush(<SearchBar />)
    expect(screen.queryByTestId(TestID.NavSearchInput)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Search tokens')).toBeInTheDocument()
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

    it('mounts SearchBar with enableStatsigEventLogging and survives unmount', async () => {
      const { unmount } = await renderAndFlush(
        <StatsigTestProvider enableStatsigEventLogging>
          <SearchBar />
        </StatsigTestProvider>,
      )
      expect(screen.getByTestId(TestID.NavSearchInput)).toBeInTheDocument()
      unmount()
    })
  })
})
