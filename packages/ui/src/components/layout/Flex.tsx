import type { Insets } from 'react-native'
import type {
  GetFinalProps,
  RNTamaguiViewNonStyleProps,
  StackStyleBase,
  VariantSpreadExtras,
  VariantSpreadFunction,
} from '@tamagui/core'
import { GetProps, SizeTokens, View, styled } from 'tamagui'

/** View's style props type — used so variant config matches what styled(View) passes. */
type ViewStyleProps = Partial<GetFinalProps<RNTamaguiViewNonStyleProps, StackStyleBase, {}>>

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

/**
 * Explicit variant props so consumers (e.g. apps/web) get correct types.
 * Tamagui's GetProps may not always expose variant props in cross-package usage.
 */
export type FlexProps = FlexStyledProps & {
  row?: boolean
  shrink?: boolean
  grow?: boolean
  fill?: boolean
  centered?: boolean
}

export const Flex = FlexStyled as React.ForwardRefExoticComponent<
  FlexProps & React.RefAttributes<unknown>
>
