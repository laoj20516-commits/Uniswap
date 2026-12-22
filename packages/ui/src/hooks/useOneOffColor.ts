import { useMemo } from 'react'
import { useIsDarkMode } from 'ui/src/hooks/useIsDarkMode'
import {
  getOneOffColor,
  oneOffColorsDark,
  oneOffColorsLight,
  type OneOffColorKey,
  type OneOffColorPalette,
} from 'ui/src/theme/color/oneOffColors'

/**
 * MOB-160: theme-aware one-off color for React.
 * Matches {@link getOneOffColor} for the active light/dark variant from {@link useIsDarkMode}
 * (Tamagui `useThemeName`).
 */
export function useOneOffColor(key: OneOffColorKey): string {
  const isDarkMode = useIsDarkMode()
  return useMemo(() => getOneOffColor(key, isDarkMode ? 'dark' : 'light'), [isDarkMode, key])
}

/**
 * Full one-off palette for the current theme (MOB-160).
 * Prefer {@link useOneOffColor} for a single key; use this when you need many entries at once
 * (e.g. charts, style objects) without N separate hook calls.
 */
export function useOneOffColors(): OneOffColorPalette {
  const isDarkMode = useIsDarkMode()
  return useMemo(() => (isDarkMode ? oneOffColorsDark : oneOffColorsLight), [isDarkMode])
}
