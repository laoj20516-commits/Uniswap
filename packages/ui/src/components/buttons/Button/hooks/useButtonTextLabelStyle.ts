import { useStyle, type TextProps } from 'tamagui'
import { CustomButtonText } from 'ui/src/components/buttons/Button/components/CustomButtonText/CustomButtonText'
import type { ButtonVariantProps } from 'ui/src/components/buttons/Button/types'

/**
 * Resolved label/icon colors from `CustomButtonText` rules (same as `useStyle(..., { forComponent: CustomButtonText })`).
 * Tamagui’s `useStyle` return type is intentionally loose; we narrow once here instead of at every call site.
 */
export type ButtonTextLabelStyle = Pick<TextProps, 'color' | '$group-item-hover'>

export type UseButtonTextLabelStyleInput = Pick<
  ButtonVariantProps,
  'variant' | 'emphasis' | 'disabled' | 'custom-background-color'
>

/**
 * Resolves button label styling as if it were applied to `CustomButtonText` (icons/loaders match that palette).
 * Prefer calling once per `Button` / `IconButton` / `DropdownButton` and passing the result to
 * `ThemedIconFromLabelStyle` / `ThemedSpinningLoaderFromLabelStyle` to avoid duplicate `useStyle` work.
 */
export function useButtonTextLabelStyle({
  variant,
  emphasis,
  disabled,
  'custom-background-color': customBackgroundColor,
}: UseButtonTextLabelStyleInput): ButtonTextLabelStyle {
  const raw = useStyle(
    {
      variant,
      emphasis,
      disabled,
      'custom-background-color': customBackgroundColor,
    },
    { forComponent: CustomButtonText },
  )
  return raw as ButtonTextLabelStyle
}
