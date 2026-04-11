import { SearchBar } from 'components/NavBar/SearchBar'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import mockMediaSize from 'test-utils/mockMediaSize'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'
import { render, screen } from 'test-utils/render'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'

jest.mock('tamagui', () => ({
  ...jest.requireActual('tamagui'),
  useMedia: jest.fn(),
}))

describe('disable nft on searchbar', () => {
  beforeEach(() => {
    mockMediaSize('xxl')
  })

  it('should render searchbar on larger screen', async () => {
    render(<SearchBar />)
    await flushProviderAsyncState()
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
      const { unmount } = render(
        <StatsigTestProvider enableStatsigEventLogging>
          <SearchBar />
        </StatsigTestProvider>,
      )
      await flushProviderAsyncState()
      expect(screen.getByTestId('nav-search-input')).toBeInTheDocument()
      unmount()
    })
  })
})
