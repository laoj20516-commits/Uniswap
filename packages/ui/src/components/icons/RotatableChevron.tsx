import { memo } from 'react'
import { I18nManager } from 'react-native'
import { ColorTokens } from 'tamagui'
import { IconProps } from 'ui/src/components/factories/createIcon'
// Relative import avoids loading `icons/index` barrel (hundreds of icon modules) for a single glyph.
import { Flex, FlexProps } from 'ui/src/components/layout'
import { isWeb } from 'utilities/src/platform'
import { Chevron } from './Chevron'

type Props = {
  width?: string | number
  height?: string | number
  direction?: 'up' | 'right' | 'down' | 'left' | 'start' | 'end'
  color?: ColorTokens
} & Omit<FlexProps, 'direction' | '$group-item-hover'> &
  Pick<IconProps, '$group-item-hover'>

function _RotatableChevron({
  color,
  width = 24,
  height = 24,
  direction = 'start',
  animation = isWeb ? 'fast' : undefined,
  '$group-item-hover': $groupItemHover,
  ...rest
}: Props): JSX.Element {
  let degree: string
  switch (direction) {
    case 'start':
      degree = I18nManager.isRTL ? '180deg' : '0deg'
      break
    case 'end':
      degree = I18nManager.isRTL ? '0deg' : '180deg'
      break
    case 'up':
      degree = '90deg'
      break
    case 'right':
      degree = '180deg'
      break
    case 'down':
      degree = '270deg'
      break
    case 'left':
    default:
      degree = '0deg'
      break
  }

  return (
    <Flex
      centered
      borderRadius="$roundedFull"
      {...(animation != null ? { animation } : {})}
      {...(isWeb ? { rotate: degree } : { style: { transform: [{ rotate: degree }] } })}
      {...rest}
    >
      {/* @ts-expect-error TODO(MOB-1570) this works but we should migrate to size prop */}
      <Chevron $group-item-hover={$groupItemHover} color={color} height={height} width={width} />
    </Flex>
  )
}
export const RotatableChevron = memo(_RotatableChevron)
