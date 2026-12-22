import { useIsMobile } from 'hooks/screenSize/useIsMobile'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

jest.mock('ui/src/tamagui/useMedia', () => ({
  useMedia: jest.fn(),
}))

import { useMedia } from 'ui/src/tamagui/useMedia'

describe('useIsMobile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return true when useMedia().md is true', async () => {
    mocked(useMedia).mockReturnValue({ md: true } as ReturnType<typeof useMedia>)

    const { result } = await renderHookAndFlush(() => useIsMobile())

    expect(result.current).toBe(true)
  })

  it('should return false when useMedia().md is false', async () => {
    mocked(useMedia).mockReturnValue({ md: false } as ReturnType<typeof useMedia>)

    const { result } = await renderHookAndFlush(() => useIsMobile())

    expect(result.current).toBe(false)
  })
})
