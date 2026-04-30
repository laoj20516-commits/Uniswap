import { SearchBar } from 'components/NavBar/SearchBar'
import mockMediaSize from 'test-utils/mockMediaSize'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'

// Align with production: `useMedia` comes from `ui/src` → `./tamagui/useMedia`, not a direct `tamagui` import.
jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

describe('disable nft on searchbar', () => {
  beforeEach(() => {
    mockMediaSize('xxl')
  })

  it('should render searchbar on larger screen', async () => {
    await renderAndFlush(<SearchBar />)
    expect(screen.getByTestId('nav-search-input')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search tokens')).toBeInTheDocument()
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
      mockMediaSize('xxl')
      const { unmount } = await renderAndFlush(
        <StatsigTestProvider enableStatsigEventLogging>
          <SearchBar />
        </StatsigTestProvider>,
      )
      expect(screen.getByTestId('nav-search-input')).toBeInTheDocument()
      unmount()
    })
  })
})
