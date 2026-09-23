jest.mock('lib/styled-components', () =>
  jest.requireActual<typeof import('test-utils/mockLibStyledComponents')>(
    'test-utils/mockLibStyledComponents',
  ).createLibStyledComponentsMock({
    accent1: '#FF007A',
  }),
)

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => (key === 'common.volume' ? 'volume' : key),
  }),
}))

import { act, fireEvent, render, screen } from '@testing-library/react'
import { filterTimeAtom } from 'components/Tokens/state'
import VolumeTimeFrameSelector, {
  DISPLAYS,
} from 'components/Tokens/TokenTable/VolumeTimeFrameSelector'
import { TimePeriod } from 'graphql/data/util'
import { Provider as JotaiProvider, createStore } from 'jotai'
import { createExploreContextValue } from 'state/explore/exploreStatsTestFixtures'
import { ExploreContext } from 'state/explore'
import { EXPLORE_TOKEN_ORDERED_TIME_PERIODS } from 'state/explore/tokenTimePeriodPipeline'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import { useMedia } from 'ui/src/tamagui/useMedia'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { createMockMediaState } from 'test-utils/mockMediaSize'
import { mocked } from 'test-utils/mocked'

function renderSelector(initialPeriod = TimePeriod.DAY) {
  const store = createStore()
  store.set(filterTimeAtom, initialPeriod)
  return {
    store,
    ...render(
      <SharedUIUniswapProvider>
        <JotaiProvider store={store}>
          <ExploreContext.Provider value={createExploreContextValue()}>
            <VolumeTimeFrameSelector />
          </ExploreContext.Provider>
        </JotaiProvider>
      </SharedUIUniswapProvider>,
    ),
  }
}

describe('VolumeTimeFrameSelector', () => {
  beforeEach(() => {
    mocked(useMedia).mockReturnValue(createMockMediaState({ xl: false, lg: true }))
  })

  it('should render a menu item for each Explore pipeline time period', () => {
    renderSelector()
    act(() => {
      fireEvent.click(screen.getByTestId(TestID.TimeSelector))
    })
    for (const period of EXPLORE_TOKEN_ORDERED_TIME_PERIODS) {
      expect(screen.getAllByTestId(DISPLAYS[period]).length).toBeGreaterThan(0)
    }
  })

  it('should update filterTimeAtom when a different period is selected', () => {
    const { store } = renderSelector(TimePeriod.DAY)
    act(() => {
      fireEvent.click(screen.getByTestId(TestID.TimeSelector))
      const weekOptions = screen.getAllByTestId(DISPLAYS[TimePeriod.WEEK])
      fireEvent.click(weekOptions[weekOptions.length - 1]!)
    })
    expect(store.get(filterTimeAtom)).toBe(TimePeriod.WEEK)
  })
})
