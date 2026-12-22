import { act, renderHook } from '@testing-library/react'
import { useIsDarkMode } from 'ui/src/hooks/useIsDarkMode'
import { useOneOffColor, useOneOffColors } from 'ui/src/hooks/useOneOffColor'
import {
  ONE_OFF_COLOR_KEYS,
  getOneOffColor,
  oneOffColorsDark,
  oneOffColorsLight,
  type OneOffColorKey,
} from 'ui/src/theme/color/oneOffColors'

jest.mock('ui/src/hooks/useIsDarkMode', () => ({
  useIsDarkMode: jest.fn(),
}))

const mockUseIsDarkMode = useIsDarkMode as jest.MockedFunction<typeof useIsDarkMode>

describe('useOneOffColor (MOB-160)', () => {
  beforeEach(() => {
    mockUseIsDarkMode.mockReset()
  })

  it('returns light palette when not in dark mode', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result } = renderHook(() => useOneOffColor('blue400'))
    expect(result.current).toBe(getOneOffColor('blue400', 'light'))
  })

  it('returns dark palette when in dark mode', () => {
    mockUseIsDarkMode.mockReturnValue(true)
    const { result } = renderHook(() => useOneOffColor('shadowBranded'))
    expect(result.current).toBe(getOneOffColor('shadowBranded', 'dark'))
  })

  it('updates when dark mode toggles', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result, rerender } = renderHook(() => useOneOffColor('accentBranded'))
    expect(result.current).toBe(getOneOffColor('accentBranded', 'light'))

    mockUseIsDarkMode.mockReturnValue(true)
    act(() => {
      rerender()
    })
    expect(result.current).toBe(getOneOffColor('accentBranded', 'dark'))
  })

  it('updates when key changes at fixed theme', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result, rerender } = renderHook(
      ({ key }: { key: OneOffColorKey }) => useOneOffColor(key),
      {
        initialProps: { key: 'blue400' as OneOffColorKey },
      },
    )
    expect(result.current).toBe(getOneOffColor('blue400', 'light'))

    rerender({ key: 'fiatBanner' as OneOffColorKey })
    expect(result.current).toBe(getOneOffColor('fiatBanner', 'light'))
  })

  it.each([...ONE_OFF_COLOR_KEYS])(
    'matches getOneOffColor for key %s in light and dark',
    (key: OneOffColorKey) => {
      mockUseIsDarkMode.mockReturnValue(false)
      const { result: lightResult, rerender } = renderHook(() => useOneOffColor(key))
      expect(lightResult.current).toBe(getOneOffColor(key, 'light'))

      mockUseIsDarkMode.mockReturnValue(true)
      rerender()
      expect(lightResult.current).toBe(getOneOffColor(key, 'dark'))
    },
  )
})

describe('useOneOffColors (MOB-160)', () => {
  beforeEach(() => {
    mockUseIsDarkMode.mockReset()
  })

  it('returns light palette object when not in dark mode', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result } = renderHook(() => useOneOffColors())
    expect(result.current).toBe(oneOffColorsLight)
  })

  it('returns dark palette object when in dark mode', () => {
    mockUseIsDarkMode.mockReturnValue(true)
    const { result } = renderHook(() => useOneOffColors())
    expect(result.current).toBe(oneOffColorsDark)
  })

  it('switches palette reference when dark mode toggles', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result, rerender } = renderHook(() => useOneOffColors())
    const lightRef = result.current
    expect(lightRef).toBe(oneOffColorsLight)

    mockUseIsDarkMode.mockReturnValue(true)
    act(() => {
      rerender()
    })
    expect(result.current).toBe(oneOffColorsDark)
    expect(result.current).not.toBe(lightRef)
  })

  it('each entry matches getOneOffColor for current theme', () => {
    mockUseIsDarkMode.mockReturnValue(false)
    const { result } = renderHook(() => useOneOffColors())
    for (const key of ONE_OFF_COLOR_KEYS) {
      expect(result.current[key]).toBe(getOneOffColor(key, 'light'))
    }
  })
})
