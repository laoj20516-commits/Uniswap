import 'ui/src/tamagui.config'
import type { ForwardRefExoticComponent, RefAttributes } from 'react'
import type { Insets } from 'react-native'
import type { RNTamaguiViewNonStyleProps } from '@tamagui/core'
import type {
  GetFinalProps,
  StackStyleBase,
  VariantSpreadExtras,
  VariantSpreadFunction,
} from '@tamagui/web'
import { GetProps, SizeTokens, View, styled } from 'tamagui'
import { withAnimated } from 'ui/src/components/factories/animated'

/** View's style props type — used so variant config matches what styled(View) passes. */
// Third generic: Tamagui static config slot (no extra props on View here).
type ViewStyleProps = Partial<
  GetFinalProps<RNTamaguiViewNonStyleProps, StackStyleBase, Record<string, unknown>>
>

import { animationsEnter, animationsEnterExit, animationsExit } from 'ui/src/animations/presets'

export const flexStyles = {
  fill: { flex: 1 },
  grow: { flexGrow: 1 },
  shrink: { flexShrink: 1 },
}

type SizeOrNumber = number | SizeTokens

type InsetValue = SizeOrNumber | Insets

type SizedInset = {
  top: SizeOrNumber
  left: SizeOrNumber
  right: SizeOrNumber
  bottom: SizeOrNumber
}

const getInset = (val: SizeOrNumber): SizedInset => ({
  top: val,
  right: val,
  bottom: val,
  left: val,
})

/** Inset variant: uses View's actual Props type so config is compatible with styled(View). */
const insetVariant: VariantSpreadFunction<ViewStyleProps, InsetValue> = (
  val: InsetValue,
  _config: VariantSpreadExtras<ViewStyleProps>,
) => {
  const resolved = val && typeof val === 'object' ? val : getInset(val)
  return resolved as NonNullable<ReturnType<VariantSpreadFunction<ViewStyleProps, InsetValue>>>
}

const FlexStyled = styled(View, {
  flexDirection: 'column',

  variants: {
    inset: insetVariant,

    row: {
      true: {
        flexDirection: 'row',
      },
      false: {
        flexDirection: 'column',
      },
    },

    shrink: {
      true: {
        flexShrink: 1,
      },
    },

    grow: {
      true: {
        flexGrow: 1,
      },
    },

    fill: {
      true: {
        flex: 1,
      },
    },

    centered: {
      true: {
        alignItems: 'center',
        justifyContent: 'center',
      },
    },

    animateEnter: animationsEnter,
    animateExit: animationsExit,
    animateEnterExit: animationsEnterExit,
  } as const,
})

/** Base props from Tamagui styled component */
type FlexStyledProps = GetProps<typeof FlexStyled>

/** Preset keys for `Flex` enter / exit animations (Tamagui `GetProps` can infer these too narrowly). */
export type FlexAnimateEnterKey = keyof typeof animationsEnter
export type FlexAnimateExitKey = keyof typeof animationsExit
export type FlexAnimateEnterExitKey = keyof typeof animationsEnterExit

/**
 * Explicit variant props so consumers (e.g. apps/web) get correct types.
 * Tamagui's GetProps may not always expose variant props in cross-package usage.
 */
export type FlexProps = Omit<FlexStyledProps, 'animateEnter' | 'animateExit' | 'animateEnterExit'> & {
  row?: boolean
  shrink?: boolean
  grow?: boolean
  fill?: boolean
  centered?: boolean
  animateEnter?: FlexAnimateEnterKey
  animateExit?: FlexAnimateExitKey
  animateEnterExit?: FlexAnimateEnterExitKey
}

export const Flex = FlexStyled as ForwardRefExoticComponent<FlexProps & RefAttributes<unknown>>

/**
 * Use only when Reanimated `useAnimatedStyle` / gesture-driven `style` is required.
 * For mount/unmount transitions, prefer {@link Flex} with `animateEnter` / `animateEnterExit` and `animation`.
 *
 * Explicit `FlexProps` generic keeps JSX props aligned with {@link Flex} (animation preset unions), independent of Reanimated’s `AnimateProps` return type.
 */
export const FlexReanimated = withAnimated<FlexProps>(FlexStyled)
