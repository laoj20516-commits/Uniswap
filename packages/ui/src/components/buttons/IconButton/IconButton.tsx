import { forwardRef } from 'react'
import { styled, type GetProps, type TamaguiElement } from 'tamagui'
import { CustomButtonFrame } from 'ui/src/components/buttons/Button/components/CustomButtonFrame/CustomButtonFrame'
import { ThemedIconFromLabelStyle } from 'ui/src/components/buttons/Button/components/ThemedIcon'
import { ThemedSpinningLoaderFromLabelStyle } from 'ui/src/components/buttons/Button/components/ThemedSpinnerLoader'
import { useButtonAnimationOnChange } from 'ui/src/components/buttons/Button/hooks/useButtonAnimationOnChange'
import { useButtonTextLabelStyle } from 'ui/src/components/buttons/Button/hooks/useButtonTextLabelStyle'
import type { ButtonProps } from 'ui/src/components/buttons/Button/types'
import { getIsButtonDisabled } from 'ui/src/components/buttons/Button/utils/getIsButtonDisabled'
import {
  getButtonFrameAnimationProps,
  HostTestableButtonShell,
  resolveHostTestableButtonFrameProps,
} from 'ui/src/utils/resolveHostTestableFrameAnimation'

// Helper to omit keys from a type that have a certain string (lowercased) in the name
type OmitIncludingToLowercase<T, Str extends string> = {
  [K in keyof T as K extends string
    ? Lowercase<K> extends `${string}${Lowercase<Str>}${string}`
      ? never
      : K
    : never]: T[K]
}

// For example, this includes `minHeight` as well as `height` (as well as ~60 other props)
type OmittedButtonProps = OmitIncludingToLowercase<
  ButtonProps,
  'flex' | 'icon' | 'size' | 'height' | 'width'
>

export type IconButtonProps = {
  icon: Required<ButtonProps['icon']>
  size?: ButtonProps['size']
} & OmittedButtonProps

const IconButtonFrame = styled(CustomButtonFrame, {
  variants: {
    size: {
      xxsmall: {
        p: '$spacing6',
        borderRadius: '$rounded12',
      },
      xsmall: {
        p: '$spacing8',
        borderRadius: '$rounded12',
      },
      small: {
        p: '$spacing8',
        borderRadius: '$rounded12',
      },
      medium: {
        p: '$spacing12',
        borderRadius: '$rounded16',
      },
      large: {
        p: '$spacing16',
        borderRadius: '$rounded20',
      },
    },
  } as const,
})

export const IconButton = forwardRef<TamaguiElement, IconButtonProps>(function IconButton(
  {
    icon,
    shouldAnimateBetweenLoadingStates = true,
    loading,
    disabled: propDisabled,
    isDisabled: legacyIsDisabled,
    size = 'medium',
    variant = 'default',
    emphasis = 'primary',
    focusScaling = 'equal:smaller-button',
    onPress,
    onPressIn,
    ...props
  },
  ref,
) {
  useButtonAnimationOnChange({
    shouldAnimateBetweenLoadingStates,
    loading,
  })

  const buttonDisabled = getIsButtonDisabled({
    disabled: propDisabled,
    isDisabled: legacyIsDisabled,
    loading,
  })
  const handleOnPress = buttonDisabled && onPressIn ? onPressIn : onPress
  const hostDisabled = Boolean(buttonDisabled && !props.onDisabledPress && !onPressIn)

  const labelStyle = useButtonTextLabelStyle({
    variant,
    emphasis,
    disabled: buttonDisabled,
    'custom-background-color': props.backgroundColor,
  })

  const { frameProps, hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
    ...props,
    onPressIn,
  })
  const framePropsForHost = frameProps as Omit<GetProps<typeof IconButtonFrame>, 'animation'>

  return (
    <HostTestableButtonShell hostTestId={hostTestId} fill={false} disabled={hostDisabled}>
      <IconButtonFrame
        ref={ref}
        fill={false}
        size={size}
        variant={variant}
        emphasis={emphasis}
        focusScaling={focusScaling}
        {...framePropsForHost}
        {...getButtonFrameAnimationProps(animationForFrame)}
        disabled={buttonDisabled}
        onPress={handleOnPress}
      >
        <ThemedIconFromLabelStyle labelStyle={labelStyle} size={size} typeOfButton="icon">
          {loading ? undefined : icon}
        </ThemedIconFromLabelStyle>

        {loading ? (
          <ThemedSpinningLoaderFromLabelStyle
            labelStyle={labelStyle}
            size={size}
            typeOfButton="icon"
          />
        ) : null}
      </IconButtonFrame>
    </HostTestableButtonShell>
  )
})
