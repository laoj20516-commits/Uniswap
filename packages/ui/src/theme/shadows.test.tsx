import { renderHook } from '@testing-library/react-hooks'
import type { ReactNode } from 'react'
import { TamaguiProvider } from 'tamagui'
import { config } from 'ui/src/tamagui.config'
import { SharedUIUniswapProvider } from 'ui/src/test/render'
import {
  sporeShadowDark,
  sporeShadowLight,
  sporeShadowThemes,
  useShadowPropsMedium,
  useShadowPropsShort,
  useSporeShadows,
} from 'ui/src/theme/shadows'
import { isWeb } from 'utilities/src/platform'

describe('theme/shadows', () => {
  it('re-exports spore shadow themes that match light/dark tokens', () => {
    expect(sporeShadowThemes.light).toBe(sporeShadowLight)
    expect(sporeShadowThemes.dark).toBe(sporeShadowDark)
  })

  describe('useSporeShadows', () => {
    it('returns dark theme shadows when Tamagui theme is dark', () => {
      const { result } = renderHook(() => useSporeShadows(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
        ),
      })

      expect(result.current.short).toEqual({
        shadowColor: sporeShadowDark.short.native.shadowColor,
        shadowOffset: sporeShadowDark.short.native.shadowOffset,
        shadowRadius: sporeShadowDark.short.native.shadowRadius,
      })
      expect(result.current.medium).toEqual({
        shadowColor: sporeShadowDark.medium.native.shadowColor,
        shadowOffset: sporeShadowDark.medium.native.shadowOffset,
        shadowRadius: sporeShadowDark.medium.native.shadowRadius,
      })
    })

    it('returns light theme shadows when Tamagui theme is light', () => {
      const { result } = renderHook(() => useSporeShadows(), {
        wrapper: ({ children }: { children: ReactNode }) => (
          <TamaguiProvider config={config} defaultTheme="light">
            {children}
          </TamaguiProvider>
        ),
      })

      expect(result.current.short).toEqual({
        shadowColor: sporeShadowLight.short.native.shadowColor,
        shadowOffset: sporeShadowLight.short.native.shadowOffset,
        shadowRadius: sporeShadowLight.short.native.shadowRadius,
      })
      expect(result.current.medium).toEqual({
        shadowColor: sporeShadowLight.medium.native.shadowColor,
        shadowOffset: sporeShadowLight.medium.native.shadowOffset,
        shadowRadius: sporeShadowLight.medium.native.shadowRadius,
      })
    })
  })

  it('useShadowPropsShort matches useSporeShadows().short', () => {
    const spore = renderHook(() => useSporeShadows(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
      ),
    })
    const shortOnly = renderHook(() => useShadowPropsShort(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
      ),
    })

    expect(shortOnly.result.current).toEqual(spore.result.current.short)
  })

  it('useShadowPropsMedium matches useSporeShadows().medium', () => {
    const spore = renderHook(() => useSporeShadows(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
      ),
    })
    const mediumOnly = renderHook(() => useShadowPropsMedium(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
      ),
    })

    expect(mediumOnly.result.current).toEqual(spore.result.current.medium)
  })

  it('uses native shadow props in jest-expo (isWeb is false)', () => {
    expect(isWeb).toBe(false)

    const { result } = renderHook(() => useSporeShadows(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <SharedUIUniswapProvider>{children}</SharedUIUniswapProvider>
      ),
    })

    expect(result.current.short).toHaveProperty('shadowColor')
    expect(result.current.short).toHaveProperty('shadowRadius')
    expect(result.current.short).not.toHaveProperty('$platform-web')
  })
})
