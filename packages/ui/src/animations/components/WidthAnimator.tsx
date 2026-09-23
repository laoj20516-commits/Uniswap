import { useState, type Ref } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { View, useEvent, type GetProps, type TamaguiElement } from 'tamagui'

export type WidthAnimatorProps = {
  open?: boolean
  /**
   * Fixed outer height. When omitted, height follows children `onLayout` (`visibleHeight`).
   */
  height?: number
  /**
   * When `open` is false: if false (default), only width collapses to 0 (horizontal collapse).
   * If true, height also goes to 0 (full collapse).
   */
  collapseHeightWhenClosed?: boolean
}

type WidthAnimatorStyledProps = GetProps<typeof View> & WidthAnimatorProps

export const WidthAnimator = View.styleable<WidthAnimatorProps>(
  (props: WidthAnimatorStyledProps, ref: Ref<TamaguiElement>) => {
    const {
      open = true,
      height: heightProp,
      collapseHeightWhenClosed = false,
      children,
      pointerEvents,
      ...rest
    } = props
    const [visibleWidth, setVisibleWidth] = useState(0)
    const [visibleHeight, setVisibleHeight] = useState(0)

    const onLayout = useEvent(({ nativeEvent }: LayoutChangeEvent) => {
      const { width, height } = nativeEvent.layout
      if (width > 0) {
        setVisibleWidth(width)
      }
      if (height > 0) {
        setVisibleHeight(height)
      }
    })

    const resolvedHeight =
      heightProp !== undefined
        ? !open && collapseHeightWhenClosed
          ? 0
          : heightProp
        : !open && collapseHeightWhenClosed
        ? 0
        : visibleHeight

    const resolvedWidth = open ? visibleWidth : 0

    return (
      <View
        ref={ref}
        animation="fast"
        enterStyle={{ opacity: 0 }}
        exitStyle={{ opacity: 0 }}
        height={resolvedHeight}
        overflow="hidden"
        width={resolvedWidth}
        {...rest}
        pointerEvents={!open ? 'none' : pointerEvents}
      >
        <View position="absolute" onLayout={onLayout}>
          {children}
        </View>
      </View>
    )
  },
)
