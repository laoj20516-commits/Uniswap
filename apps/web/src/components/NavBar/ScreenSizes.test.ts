import { act, renderHook } from 'test-utils/renderHookUnit'
import {
  DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX,
  useTabsVisible,
} from 'components/NavBar/ScreenSizes'
import { useAccount } from 'hooks/useAccount'
import {
  createMockAppAccountConnected,
  createMockAppAccountDisconnected,
} from 'test-utils/appAccountTestDoubles'
import { installMatchMediaMock } from 'test-utils/matchMediaTestDoubles'
import { mocked } from 'test-utils/mocked'
import { createMockMediaState } from 'test-utils/mockMediaSize'
import { getAddress } from 'viem'
import { useMedia } from 'ui/src/tamagui/useMedia'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

const CONNECTED_ACCOUNT = createMockAppAccountConnected({
  address: getAddress('0x1111111111111111111111111111111111111111'),
  chainId: UniverseChainId.Mainnet,
})
const DISCONNECTED_ACCOUNT = createMockAppAccountDisconnected()

describe('useTabsVisible', () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  it(`should use production disconnected collapse max-width ${DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX}px`, () => {
    expect(DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX).toBe(680)
  })

  it('should hide tabs when media.md is true', () => {
    const { restore } = installMatchMediaMock(false)
    mocked(useMedia).mockReturnValue(createMockMediaState({ md: true }))
    mocked(useAccount).mockReturnValue(DISCONNECTED_ACCOUNT)

    const { result, unmount } = renderHook(() => useTabsVisible())
    expect(result.current).toBe(false)
    unmount()
    restore()
  })

  it('should show tabs when connected above md regardless of crowded query', () => {
    const { restore } = installMatchMediaMock(true)
    mocked(useMedia).mockReturnValue(createMockMediaState())
    mocked(useAccount).mockReturnValue(CONNECTED_ACCOUNT)

    const { result, unmount } = renderHook(() => useTabsVisible())
    expect(result.current).toBe(true)
    unmount()
    restore()
  })

  it('should hide tabs when disconnected and viewport is within crowded max-width', () => {
    const { restore } = installMatchMediaMock(true)
    mocked(useMedia).mockReturnValue(createMockMediaState())
    mocked(useAccount).mockReturnValue(DISCONNECTED_ACCOUNT)

    const { result, unmount } = renderHook(() => useTabsVisible())
    expect(result.current).toBe(false)
    expect(window.matchMedia).toHaveBeenCalledWith(
      `(max-width: ${DISCONNECTED_TABS_COLLAPSED_MAX_WIDTH_PX}px)`,
    )
    unmount()
    restore()
  })

  it('should show tabs when disconnected and viewport is wider than crowded max-width', () => {
    const { setMatches, restore } = installMatchMediaMock(true)
    mocked(useMedia).mockReturnValue(createMockMediaState())
    mocked(useAccount).mockReturnValue(DISCONNECTED_ACCOUNT)

    const { result, unmount } = renderHook(() => useTabsVisible())
    expect(result.current).toBe(false)

    act(() => {
      setMatches(false)
    })
    expect(result.current).toBe(true)

    unmount()
    restore()
  })
})
