import React from 'react'
import Animated from 'react-native-reanimated'

/**
 * Reanimated's `AnimateProps` strips `children` and merges layout-animation prop unions that clash
 * with Tamagui variants (e.g. `animateEnterExit`). We keep the wrapped component's prop surface.
 */
export function withAnimated<Props extends object>(
  WrappedComponent: React.ComponentType<Props>,
): React.ComponentType<Props> {
  const displayName = WrappedComponent.displayName || WrappedComponent.name || 'Component'

  class WithAnimated extends React.Component<Props> {
    static displayName = `WithAnimated(${displayName})`

    render(): React.ReactNode {
      return <WrappedComponent {...this.props} />
    }
  }

  const AnimatedComponent = Animated.createAnimatedComponent(WithAnimated)
  // Reanimated declares `ComponentClass<AnimateProps<Props>>`, which is not assignable to `ComponentType<Props>`
  // (e.g. omits `children`, layout-animation prop unions clash with Tamagui). Runtime props match `Props`.
  // @ts-expect-error TS2352 — structural mismatch between Reanimated's animated component type and `Props`
  return AnimatedComponent as React.ComponentType<Props>
}
