import { View } from 'react-native'
import type { ReactNode } from 'react'

export const GestureHandlerRootView = View
export const PanGestureHandler = View
export const TapGestureHandler = View
export const LongPressGestureHandler = View
export const NativeViewGestureHandler = View
export const ScrollView = View
export const State = {}
export const Directions = {}

export const GestureDetector = ({ children }: { children?: ReactNode }) => children ?? null
export const Gesture = {
  Tap: () => ({ onStart: () => Gesture.Tap(), onEnd: () => Gesture.Tap() }),
  Pan: () => ({ onStart: () => Gesture.Pan(), onUpdate: () => Gesture.Pan(), onEnd: () => Gesture.Pan() }),
  LongPress: () => ({ onStart: () => Gesture.LongPress(), onEnd: () => Gesture.LongPress() }),
}
