import type { UseSporeColorsReturn } from 'ui/src/hooks/useSporeColors'

export type SporeColorEntry = UseSporeColorsReturn[keyof UseSporeColorsReturn]

/** Partial theme colors for tests that mock `useSporeColors`. */
export function createPartialSporeColorsMock(
  entries: Record<string, SporeColorEntry>,
): UseSporeColorsReturn {
  return entries as UseSporeColorsReturn
}
