import { memo } from 'react'
import type { ColorTokens } from 'tamagui'
import type { TypeOfButton } from 'ui/src/components/buttons/Button/components/types'
import {
  type ButtonTextLabelStyle,
  useButtonTextLabelStyle,
} from 'ui/src/components/buttons/Button/hooks/useButtonTextLabelStyle'
import { useIconSizes } from 'ui/src/components/buttons/Button/hooks/useIconSizes'
import type { ButtonVariantProps } from 'ui/src/components/buttons/Button/types'
import { SpinningLoader } from 'ui/src/loading/SpinningLoader'

type ThemedSpinningLoaderProps = Pick<
  ButtonVariantProps,
  'size' | 'variant' | 'emphasis' | 'disabled'
> & {
  typeOfButton: TypeOfButton
}

export type ThemedSpinningLoaderFromLabelStyleProps = Pick<
  ThemedSpinningLoaderProps,
  'size' | 'typeOfButton'
> & {
  labelStyle: ButtonTextLabelStyle
}

/**
 * Loader color from an existing `useButtonTextLabelStyle` result (no extra `useStyle`).
 */
export const ThemedSpinningLoaderFromLabelStyle = memo(function ThemedSpinningLoaderFromLabelStyle({
  labelStyle,
  size = 'medium',
  typeOfButton,
}: ThemedSpinningLoaderFromLabelStyleProps): JSX.Element {
  const iconSizes = useIconSizes(typeOfButton)
  const loaderSize = iconSizes[size]

  return (
    <SpinningLoader
      unstyled
      color={labelStyle.color as ColorTokens | undefined}
      size={loaderSize}
    />
  )
})

export const ThemedSpinningLoader = ({
  size = 'medium',
  variant,
  emphasis,
  disabled,
  typeOfButton,
}: ThemedSpinningLoaderProps): JSX.Element => {
  const labelStyle = useButtonTextLabelStyle({
    variant,
    emphasis,
    disabled,
    'custom-background-color': undefined,
  })

  return (
    <ThemedSpinningLoaderFromLabelStyle
      labelStyle={labelStyle}
      size={size}
      typeOfButton={typeOfButton}
    />
  )
}
