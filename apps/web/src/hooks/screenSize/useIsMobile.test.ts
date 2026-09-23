import { useIsMobile } from 'hooks/screenSize/useIsMobile'
import { mockMediaState } from 'test-utils/mockMediaSize'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

describe('useIsMobile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return true when useMedia().md is true', async () => {
    mockMediaState({ md: true })

    const { result } = await renderHookAndFlush(() => useIsMobile())

    expect(result.current).toBe(true)
  })

  it('should return false when useMedia().md is false', async () => {
    mockMediaState({ md: false })

    const { result } = await renderHookAndFlush(() => useIsMobile())

    expect(result.current).toBe(false)
  })
})
