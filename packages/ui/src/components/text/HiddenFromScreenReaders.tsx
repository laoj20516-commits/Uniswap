import { PropsWithChildren } from 'react'
import type { ViewStyle } from 'react-native'
import { Flex } from 'ui/src/components/layout'

export type HiddenFromScreenReadersProps = PropsWithChildren<{
  style?: ViewStyle
}>

export function HiddenFromScreenReaders({
  children,
  style,
}: HiddenFromScreenReadersProps): JSX.Element {
  return (
    <Flex accessibilityElementsHidden aria-hidden style={style}>
      {children}
    </Flex>
  )
}
