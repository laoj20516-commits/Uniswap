import { BottomSheetFlashList } from '@gorhom/bottom-sheet'
import { FlashList, FlashListProps } from '@shopify/flash-list'
import { forwardRef } from 'react'
import type { FlatListProps } from 'react-native'
import Animated from 'react-native-reanimated'

// difficult to properly type
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ReanimatedFlashList = Animated.createAnimatedComponent(FlashList as any) as any

// BottomSheetFlashList already wires FlashList → BottomSheetScrollView (gorhom v5+).
// Reanimated wrapper preserves animated style/prop parity with plain AnimatedFlashList.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ReanimatedBottomSheetFlashList = Animated.createAnimatedComponent(BottomSheetFlashList as any) as any

// We use `any` to make list work with forwardRef, but lose correct typing.
// Need to extend manually Pick props from FlashListProps (if not included in FlatListProps)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnimatedFlashListProps = FlatListProps<any> &
  Pick<
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    FlashListProps<any>,
    | 'disableAutoLayout'
    | 'estimatedItemSize'
    | 'estimatedListSize'
    | 'getItemType'
    | 'overrideItemLayout'
    | 'drawDistance'
  >

// difficult to properly type
export const AnimatedFlashList = forwardRef<typeof ReanimatedFlashList, AnimatedFlashListProps>(
  function _AnimatedFlashList(props, ref) {
    return <ReanimatedFlashList ref={ref} label="ReanimatedFlashList" {...props} />
  },
)

export const AnimatedBottomSheetFlashList = forwardRef<
  typeof ReanimatedBottomSheetFlashList,
  AnimatedFlashListProps
>(function _AnimatedBottomSheetFlashList(props, ref) {
  return <ReanimatedBottomSheetFlashList ref={ref} label="AnimatedBottomSheetFlashList" {...props} />
})
