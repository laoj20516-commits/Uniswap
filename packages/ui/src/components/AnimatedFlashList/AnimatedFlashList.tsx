import { BottomSheetFlashList, useBottomSheetInternal } from '@gorhom/bottom-sheet'
import { FlashList, FlashListProps } from '@shopify/flash-list'
import type { ComponentType, Ref } from 'react'
import { forwardRef } from 'react'
import type { FlatListProps } from 'react-native'
import Animated from 'react-native-reanimated'

type AnimatedFlashListRef<T> = FlashList<T>

export type { AnimatedFlashListRef }

// BottomSheetFlashList already wires FlashList → BottomSheetScrollView (gorhom v5+).
// Reanimated wrapper preserves animated style/prop parity with plain AnimatedFlashList.
const ReanimatedFlashList = Animated.createAnimatedComponent(FlashList)

type AnimatedFlashListProps<T> = FlatListProps<T> &
  Pick<
    FlashListProps<T>,
    | 'disableAutoLayout'
    | 'estimatedItemSize'
    | 'estimatedListSize'
    | 'getItemType'
    | 'overrideItemLayout'
    | 'drawDistance'
  >

type AnimatedListComponent<T> = ComponentType<
  AnimatedFlashListProps<T> & {
    ref?: Ref<AnimatedFlashListRef<T>>
    label?: string
  }
>

// Reanimated typed output is wider (`AnimateProps`) and drops/refines generic list props.
// @ts-expect-error TS2322 - runtime props match FlashList props we pass through here.
const TypedReanimatedFlashList: AnimatedListComponent<unknown> = ReanimatedFlashList
const TypedBottomSheetFlashList = BottomSheetFlashList as unknown as AnimatedListComponent<unknown>

const AnimatedFlashListBase = forwardRef<
  AnimatedFlashListRef<unknown>,
  AnimatedFlashListProps<unknown>
>(function _AnimatedFlashList(props, ref) {
  return <TypedReanimatedFlashList ref={ref} label="ReanimatedFlashList" {...props} />
})

const AnimatedBottomSheetFlashListBase = forwardRef<
  AnimatedFlashListRef<unknown>,
  AnimatedFlashListProps<unknown>
>(function _AnimatedBottomSheetFlashList(props, ref) {
  // Fallback to plain FlashList when rendered outside BottomSheet context (tests / non-sheet surfaces).
  // Inside BottomSheet, keep using BottomSheetFlashList for correct gesture/scroll integration.
  const internal = useBottomSheetInternal(true)
  if (internal === null) {
    return <TypedReanimatedFlashList ref={ref} label="AnimatedFlashList" {...props} />
  }
  return <TypedBottomSheetFlashList ref={ref} label="AnimatedBottomSheetFlashList" {...props} />
})

export const AnimatedFlashList = AnimatedFlashListBase as <T>(
  props: AnimatedFlashListProps<T> & { ref?: Ref<AnimatedFlashListRef<T>> },
) => JSX.Element

export const AnimatedBottomSheetFlashList = AnimatedBottomSheetFlashListBase as <T>(
  props: AnimatedFlashListProps<T> & { ref?: Ref<AnimatedFlashListRef<T>> },
) => JSX.Element
