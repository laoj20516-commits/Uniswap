import { useState, type Ref } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { type GetProps, type TamaguiElement, View, useEvent } from 'tamagui'

type HeightAnimatorExtra = { open?: boolean; useInitialHeight?: boolean }
type HeightAnimatorProps = GetProps<typeof View> & HeightAnimatorExtra

export const HeightAnimator = View.styleable<HeightAnimatorExtra>((props: HeightAnimatorProps, ref: Ref<TamaguiElement>) => {
  const { open = true, children, useInitialHeight, ...rest } = props
  const [visibleHeight, setVisibleHeight] = useState(useInitialHeight ? children.height : 0)

  const onLayout = useEvent(({ nativeEvent }: LayoutChangeEvent) => {
    if (nativeEvent.layout.height) {
      setVisibleHeight(nativeEvent.layout.height)
    }
  })

  return (
    <View
      ref={ref}
      animation="fast"
      enterStyle={{ opacity: 0 }}
      exitStyle={{ opacity: 0 }}
      height={open ? visibleHeight : 0}
      overflow="hidden"
      width="100%"
      {...rest}
    >
      <View position="absolute" width="100%" onLayout={onLayout}>
        {children}
      </View>
    </View>
  )
})
