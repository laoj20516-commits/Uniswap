import { fonts } from 'ui/src/theme'
import { isWeb } from 'utilities/src/platform'
import { ONE_SECOND_MS } from 'utilities/src/time/time'

// Faster color settle after web animation; mobile kept longer (this animation is fragile).
export const BALANCE_CHANGE_INDICATION_DURATION = isWeb ? ONE_SECOND_MS / 2 : ONE_SECOND_MS * 2

export const NUMBER_ARRAY = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
export const SPACE_SIZE = isWeb ? 0 : 2
export const DIGIT_HEIGHT = 40 // matches heading2 lineHeight
export const DIGIT_MAX_WIDTH = 29
export const ADDITIONAL_WIDTH_FOR_ANIMATIONS = 8

const scaleFactor = fonts.heading2.fontSize / fonts.heading1.fontSize
/** Fallback when runtime measurement not ready; single width for all digits. */
export const FALLBACK_DIGIT_WIDTHS: number[] = NUMBER_ARRAY.map(() => DIGIT_MAX_WIDTH * scaleFactor)

export const SCREEN_WIDTH_BUFFER = 50

// Used for initial layout larger than all screen sizes
export const MAX_DEVICE_WIDTH = isWeb ? undefined : 1000

export function longestCommonPrefix(a: string, b: string): string {
  let i = 0
  while (a[i] && b[i] && a[i] === b[i]) {
    i++
  }
  return a.substr(0, i)
}
