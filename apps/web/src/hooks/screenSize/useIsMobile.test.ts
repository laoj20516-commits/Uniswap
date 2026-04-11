import { renderHook } from '@testing-library/react'
import { useIsMobile } from 'hooks/screenSize/useIsMobile'
import { mocked } from 'test-utils/mocked'

jest.mock('ui/src', () => ({
  useMedia: jest.fn(),
}))

import { useMedia } from 'ui/src'

describe('useIsMobile', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return true when useMedia().md is true', () => {
    mocked(useMedia).mockReturnValue({ md: true } as ReturnType<typeof useMedia>)

    const { result } = renderHook(() => useIsMobile())

    expect(result.current).toBe(true)
  })

  it('should return false when useMedia().md is false', () => {
    mocked(useMedia).mockReturnValue({ md: false } as ReturnType<typeof useMedia>)

    const { result } = renderHook(() => useIsMobile())

    expect(result.current).toBe(false)
  })
})
