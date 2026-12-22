import { cloneElement, memo } from 'react'
import { TypeOfButton } from 'ui/src/components/buttons/Button/components/types'
import {
  type ButtonTextLabelStyle,
  useButtonTextLabelStyle,
} from 'ui/src/components/buttons/Button/hooks/useButtonTextLabelStyle'
import { useIconSizes } from 'ui/src/components/buttons/Button/hooks/useIconSizes'
import type { ButtonVariantProps } from 'ui/src/components/buttons/Button/types'

export type { ButtonTextLabelStyle } from 'ui/src/components/buttons/Button/hooks/useButtonTextLabelStyle'

export type ThemedIconProps = ButtonVariantProps & {
  typeOfButton: TypeOfButton
  children?: JSX.Element
}

export type ThemedIconFromLabelStyleProps = Pick<
  ThemedIconProps,
  'size' | 'typeOfButton' | 'children'
> & {
  labelStyle: ButtonTextLabelStyle
}

/**
 * Icon theming using a label style already resolved via `useButtonTextLabelStyle` (avoids a second `useStyle` in the same button).
 */
export const ThemedIconFromLabelStyle = memo(function ThemedIconFromLabelStyle({
  labelStyle,
  children,
  size = 'medium',
  typeOfButton,
}: ThemedIconFromLabelStyleProps): JSX.Element | null {
  const iconSizes = useIconSizes(typeOfButton)
  const { color, '$group-item-hover': groupItemHover } = labelStyle

  if (!children) {
    return null
  }

  const finalGroupItemHover = children.props?.['$group-item-hover'] ?? groupItemHover

  const width = iconSizes[size]
  const height = width

  return cloneElement(children, {
    color: children.props?.color ?? color,
    width,
    height,
    '$group-item-hover': finalGroupItemHover,
  })
})

/* Note: This will only pass the themed props to the component that is a direct child
 * If this is an icon created by `createIcon`, great
 * Otherwise, if there's a wrapper, the wrapper will need to pass the props down to the icon created by `createIcon`
 */
const _ThemedIcon = ({
  children,
  size = 'medium',
  variant,
  disabled,
  emphasis,
  typeOfButton,
  'custom-background-color': customBackgroundColor,
}: ThemedIconProps): JSX.Element | null => {
  const labelStyle = useButtonTextLabelStyle({
    variant,
    emphasis,
    disabled,
    'custom-background-color': customBackgroundColor,
  })

  return (
    <ThemedIconFromLabelStyle labelStyle={labelStyle} size={size} typeOfButton={typeOfButton}>
      {children}
    </ThemedIconFromLabelStyle>
  )
}

const ThemedIcon = memo(_ThemedIcon)

export { ThemedIcon }
