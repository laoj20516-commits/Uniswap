import { createStyledContext, type GetThemeValueForKey } from 'tamagui'
import type { ButtonVariantProps } from 'ui/src/components/buttons/Button/types'

// this ensures that the variant can be passed to the frame but will also thread down to the inner text
export const buttonStyledContext = createStyledContext<ButtonVariantProps>({
  size: 'medium',
  variant: 'default',
  emphasis: 'primary',
  disabled: false,
  'custom-background-color': undefined,
})

const buttonLineHeightTokenBySize = {
  xxsmall: '$micro',
  xsmall: '$small',
  small: '$small',
  medium: '$large',
  large: '$large',
} as const satisfies Record<
  Required<ButtonVariantProps>['size'],
  '$micro' | '$small' | '$medium' | '$large'
>

/** Tamagui `lineHeight` tokens for `CustomButtonText` `size` variants */
export const lineHeights: Record<
  Required<ButtonVariantProps>['size'],
  GetThemeValueForKey<'lineHeight'>
> = buttonLineHeightTokenBySize

/** Same mapping as `lineHeights`, narrowed for `getLineHeightForButtonFontTokenKey` */
export const buttonFontLineHeightTokens: Record<
  Required<ButtonVariantProps>['size'],
  '$micro' | '$small' | '$medium' | '$large'
> = buttonLineHeightTokenBySize

export const lineHeightFallbacks: Record<'$micro' | '$small' | '$medium' | '$large', number> = {
  $micro: 16,
  $small: 16,
  $medium: 20,
  $large: 24,
} as const
