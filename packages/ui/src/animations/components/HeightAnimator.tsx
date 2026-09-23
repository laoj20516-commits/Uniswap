import { useCallback, useEffect, useLayoutEffect, useRef, useState, type Ref } from 'react'
import type { LayoutChangeEvent } from 'react-native'
import { View, type GetProps, type TamaguiElement, type ViewProps } from 'tamagui'
import { isTestEnv } from 'utilities/src/environment/env'

/** Longest theme transition is `lazy` (500ms); wait slightly longer so height + layout settle before unmount. */
const COLLAPSE_UNMOUNT_DELAY_MS = 550

type ViewGetProps = GetProps<typeof View>

export type HeightAnimatorExtra = {
  open?: boolean
  useInitialHeight?: boolean
  animationDisabled?: boolean
  unmountChildrenWhenCollapsed?: boolean
  styleProps?: ViewGetProps
}

type HeightAnimatorProps = ViewGetProps & HeightAnimatorExtra

const enterStyle = { opacity: 0 } satisfies ViewProps['enterStyle']
const exitStyle = { opacity: 0 } satisfies ViewProps['exitStyle']

/**
 * Production HeightAnimator (Uniswap/interface): collapse with `height={0}` + `overflow="hidden"`.
 * Tests disable animation so collapse is applied immediately (`animation={null}` when `isTestEnv()`).
 */
export const HeightAnimator = View.styleable<HeightAnimatorExtra>(
  (props: HeightAnimatorProps, ref: Ref<TamaguiElement>): JSX.Element => {
    const {
      open = true,
      animationDisabled = false,
      children,
      useInitialHeight,
      animation = 'fast',
      styleProps,
      unmountChildrenWhenCollapsed = false,
      ...rest
    } = props
    const lazyUnmount = Boolean(unmountChildrenWhenCollapsed && !useInitialHeight)
    const [visibleHeight, setVisibleHeight] = useState(useInitialHeight ? children.height : 0)
    const [renderChildren, setRenderChildren] = useState(!lazyUnmount || open)
    const lastNonZeroMeasuredHeightRef = useRef(0)

    const onLayout = useCallback(({ nativeEvent }: LayoutChangeEvent): void => {
      const h = nativeEvent.layout.height
      if (typeof h === 'number') {
        if (h > 0) {
          lastNonZeroMeasuredHeightRef.current = h
        }
        setVisibleHeight(h)
      }
    }, [])

    useLayoutEffect((): void => {
      if (!lazyUnmount) {
        setRenderChildren(true)
        return
      }

      if (animationDisabled || isTestEnv()) {
        setRenderChildren(open)
        if (!open && !useInitialHeight) {
          setVisibleHeight(0)
        }
        return
      }

      if (open) {
        setRenderChildren(true)
        if (!useInitialHeight && lastNonZeroMeasuredHeightRef.current > 0) {
          setVisibleHeight((prev: number): number =>
            prev === 0 ? lastNonZeroMeasuredHeightRef.current : prev,
          )
        }
      }
    }, [open, lazyUnmount, animationDisabled, useInitialHeight])

    useEffect((): (() => void) | undefined => {
      if (!lazyUnmount || animationDisabled || isTestEnv() || open) {
        return undefined
      }

      const id = setTimeout((): void => {
        setRenderChildren(false)
        setVisibleHeight(0)
      }, COLLAPSE_UNMOUNT_DELAY_MS)

      return (): void => {
        clearTimeout(id)
      }
    }, [open, lazyUnmount, animationDisabled])

    return (
      <View
        ref={ref}
        overflow="hidden"
        {...styleProps}
        {...rest}
        animation={animationDisabled || isTestEnv() ? null : animation}
        enterStyle={enterStyle}
        exitStyle={exitStyle}
        height={open ? visibleHeight : 0}
        width="100%"
      >
        <View position="absolute" width="100%" onLayout={onLayout}>
          {renderChildren ? children : null}
        </View>
      </View>
    )
  },
)
