import { act, renderHook } from 'test-utils/renderHookUnit'
import {
  SEARCH_BAR_VISIBLE_MIN_WIDTH_PX,
  useIsSearchBarVisible,
} from 'components/NavBar/SearchBar/useIsSearchBarVisible'
import { installMatchMediaMock } from 'test-utils/matchMediaTestDoubles'

describe('useIsSearchBarVisible', () => {
  it(`should use production min-width ${SEARCH_BAR_VISIBLE_MIN_WIDTH_PX}px`, () => {
    expect(SEARCH_BAR_VISIBLE_MIN_WIDTH_PX).toBe(1560)
  })

  it('should return true when viewport matches production search-visible query', () => {
    const { restore } = installMatchMediaMock(true)
    const { result, unmount } = renderHook(() => useIsSearchBarVisible())
    expect(result.current).toBe(true)
    expect(window.matchMedia).toHaveBeenCalledWith(`(min-width: ${SEARCH_BAR_VISIBLE_MIN_WIDTH_PX}px)`)
    unmount()
    restore()
  })

  it('should return false when viewport is below production search-visible width', () => {
    const { restore } = installMatchMediaMock(false)
    const { result, unmount } = renderHook(() => useIsSearchBarVisible())
    expect(result.current).toBe(false)
    unmount()
    restore()
  })

  it('should update when matchMedia change fires', () => {
    const { setMatches, restore } = installMatchMediaMock(false)
    const { result, unmount } = renderHook(() => useIsSearchBarVisible())
    expect(result.current).toBe(false)

    act(() => {
      setMatches(true)
    })
    expect(result.current).toBe(true)

    unmount()
    restore()
  })
})
