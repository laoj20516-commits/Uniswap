import { Fragment, cloneElement, forwardRef, useMemo } from 'react'
import { TamaguiElement, withStaticProperties, type GetProps } from 'tamagui'
import {
  ThemedIcon,
  ThemedIconFromLabelStyle,
} from 'ui/src/components/buttons/Button/components/ThemedIcon'
import { useButtonTextLabelStyle } from 'ui/src/components/buttons/Button/hooks/useButtonTextLabelStyle'
import { useIsStringOrTransTag } from 'ui/src/components/buttons/Button/hooks/useIsStringOrTransTag'
import { getIconPosition } from 'ui/src/components/buttons/Button/utils/getIconPosition'
import { getIsButtonDisabled } from 'ui/src/components/buttons/Button/utils/getIsButtonDisabled'
import { DropdownButtonFrame } from 'ui/src/components/buttons/DropdownButton/DropdownButtonFrame'
import { DropdownButtonText } from 'ui/src/components/buttons/DropdownButton/DropdownButtonText'
import {
  EXPANDED_COLOR,
  EXPANDED_HOVER_COLOR,
} from 'ui/src/components/buttons/DropdownButton/constants'
import { DropdownButtonProps } from 'ui/src/components/buttons/DropdownButton/types'
import { IconProps } from 'ui/src/components/factories/createIcon'
import { RotatableChevron } from 'ui/src/components/icons'
import { Flex } from 'ui/src/components/layout/Flex'
import {
  getButtonFrameAnimationProps,
  HostTestableButtonShell,
  resolveHostTestableButtonFrameProps,
} from 'ui/src/utils/resolveHostTestableFrameAnimation'

type LeftContainerProps = Pick<DropdownButtonProps, 'elementPositioning' | 'children' | 'icon'> & {
  label: DropdownButtonProps['children']
}

const LeftContainer = ({
  elementPositioning,
  children,
  icon,
  label,
}: LeftContainerProps): JSX.Element => {
  if (elementPositioning === 'grouped' && icon && label) {
    return (
      <Flex row alignItems="center" gap="$gap12">
        {children}
      </Flex>
    )
  }

  return <Fragment>{children}</Fragment>
}

const DropdownButtonComponent = forwardRef<TamaguiElement, DropdownButtonProps>(
  function DropdownButton(
    {
      children,
      emphasis = 'secondary',
      icon,
      disabled: propDisabled,
      isDisabled: legacyIsDisabled,
      elementPositioning = 'equal',
      isExpanded,
      onPress,
      onPressIn,
      ...props
    },
    ref,
  ) {
    const buttonDisabled = getIsButtonDisabled({
      disabled: propDisabled,
      isDisabled: legacyIsDisabled,
      loading: undefined,
    })
    const handleOnPress = buttonDisabled && onPressIn ? onPressIn : onPress
    const hostDisabled = Boolean(buttonDisabled && !onPressIn)
    const isStringOrTransTag = useIsStringOrTransTag(children)

    /* When a `dropdownSelector` has an icon and text (children), we need to add a flexGrow={1} to the Flex to make sure the icon, text, and right chevron are equally spaced */
    const SpacingElement = useMemo(() => {
      return elementPositioning !== 'grouped' && icon && children ? <Flex flexGrow={1} /> : null
    }, [elementPositioning, icon, children])

    const iconGroupItemHover: IconProps['$group-item-hover'] = useMemo(
      () =>
        isExpanded
          ? {
              color: EXPANDED_HOVER_COLOR,
            }
          : undefined,
      [isExpanded],
    )
    const iconColor = isExpanded ? EXPANDED_COLOR : undefined

    const labelStyle = useButtonTextLabelStyle({
      variant: 'default',
      emphasis,
      disabled: buttonDisabled,
      'custom-background-color': props.backgroundColor,
    })

    const { frameProps, hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
      ...props,
      onPressIn,
    })
    const framePropsForHost = frameProps as Omit<GetProps<typeof DropdownButtonFrame>, 'animation'>
    const accessibilityLabel =
      typeof framePropsForHost.accessibilityLabel === 'string'
        ? framePropsForHost.accessibilityLabel
        : isStringOrTransTag && typeof children === 'string'
        ? children
        : undefined

    return (
      <HostTestableButtonShell hostTestId={hostTestId} fill={false} disabled={hostDisabled}>
        <DropdownButtonFrame
          ref={ref}
          iconPosition={getIconPosition('before')}
          emphasis={emphasis}
          isExpanded={isExpanded}
          {...framePropsForHost}
          accessibilityLabel={accessibilityLabel}
          accessible={Boolean(handleOnPress ?? onPressIn)}
          {...getButtonFrameAnimationProps(animationForFrame)}
          disabled={buttonDisabled}
          onPress={handleOnPress}
        >
          <LeftContainer icon={icon} elementPositioning={elementPositioning} label={children}>
            <ThemedIconFromLabelStyle labelStyle={labelStyle} size={props.size} typeOfButton="button">
              {icon
                ? cloneElement(icon, {
                    color: iconColor,
                    '$group-item-hover': iconGroupItemHover,
                  })
                : undefined}
            </ThemedIconFromLabelStyle>
            {SpacingElement}

            {isStringOrTransTag ? <DropdownButtonText>{children}</DropdownButtonText> : children}
          </LeftContainer>

          {SpacingElement}

          <ThemedIconFromLabelStyle labelStyle={labelStyle} size={props.size} typeOfButton="button">
            <RotatableChevron
              color={iconColor}
              animation="fast"
              direction={isExpanded ? 'up' : 'down'}
              $group-item-hover={iconGroupItemHover}
            />
          </ThemedIconFromLabelStyle>
        </DropdownButtonFrame>
      </HostTestableButtonShell>
    )
  },
)

/**
 * A dropdown button component that can be used to select an option from a dropdown menu.
 *
 * @param {DropdownButtonProps} props - The props for the `DropdownButton` component.
 * @param {ReactNode} props.children - The content of the button.
 * @param {ButtonEmphasis} props.emphasis - The `Button` emphasis.
 * @param {ReactNode} props.icon - The icon of the button.
 * @param {ElementPositioning} props.elementPositioning - When there are both `icon` and `children`, 'grouped' will group them together on the left side of the button's container.
 * @param {boolean} props.isExpanded - Whether the button is expanded.
 * @param {boolean} [props.disabled] - Whether the button is disabled (preferred over `isDisabled`).
 * @param {boolean} [props.isDisabled] - @deprecated Use `disabled`.
 */
export const DropdownButton = withStaticProperties(DropdownButtonComponent, {
  Text: DropdownButtonText,
  Icon: ThemedIcon,
  Chevron: RotatableChevron,
})
