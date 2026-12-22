import type { IconProps as TamaguiIconProps } from '@tamagui/helpers-icon'
import type { PropsWithoutMediaStyles } from '@tamagui/web'
import { createElement, forwardRef, useState } from 'react'
import { Svg, SvgProps } from 'react-native-svg'
import { SpecificTokens, Stack, View, isWeb, styled, usePropsAndStyle } from 'tamagui'
import { withAnimated } from 'ui/src/components/factories/animated'
import {
  omitNullIconColorForSvg,
  omitWebNonDomKeysForSvg,
  sanitizeTamaguiPropsForSvg,
} from 'ui/src/components/factories/createIconSvgShared'
import type { IconSvgColor, IconSvgColorPalette } from 'ui/src/components/factories/iconSvgTypes'
import type { IconSizeTokens } from 'ui/src/theme'

export type { IconSvgColor, IconSvgColorPalette } from 'ui/src/components/factories/iconSvgTypes'

/** Tamagui icon props without the optional `Component` slot (avoids recursive `Component` typing). */
export type IconPropsBase = Omit<Omit<TamaguiIconProps, 'size' | 'width' | 'height'>, 'color'> & {
  size?: IconSizeTokens | number | { width: number; height: number }
  color?: IconSvgColor
}

type IconPropsCore = IconPropsBase

/** Core hook input (no `Component` slot — avoids circular `PropsWithoutMediaStyles` + `CreateIconGetIconProps`). */
type IconUsePropsAndStyleInputCore = Omit<
  IconPropsCore & { hoverColor?: IconPropsCore['color'] },
  'color' | 'hoverColor'
> & {
  color: IconPropsCore['color']
}

/** Hook input — `Component` is read from `propsIn`, not Tamagui-resolved `props`. */
export type IconUsePropsAndStyleInput = IconUsePropsAndStyleInputCore

/** Resolved Tamagui view props + style bucket for the icon hook (matches `usePropsAndStyle` tuple). */
export type IconUsePropsAndStyleResolved = PropsWithoutMediaStyles<IconUsePropsAndStyleInput>

/**
 * Props passed through to `react-native-svg` `Svg` (plus ref). `ref` optional on the object
 * because spreads / `forwardRef` combinations do not always carry a narrowed ref type.
 */
export type SvgPropsWithRef = SvgProps & {
  ref?: React.ForwardedRef<Svg>
  style?: SvgProps['style']
}

/** Alias for tests / consumers that snapshot Tamagui-resolved style. */
export type CreateIconTamaguiResolvedStyle = IconUsePropsAndStyleResolved

/**
 * Props passed to generated `getIcon` / custom `Component` after sanitization — **must** match what `<Svg>` accepts
 * (`react-native-svg`), not the full Tamagui view prop bag from `usePropsAndStyle`.
 */
export type CreateIconGetIconProps = SvgPropsWithRef & {
  color?: IconSvgColorPalette
}

export type IconProps = IconPropsCore & {
  Component?: React.ComponentType<CreateIconGetIconProps>
}

export type GeneratedIconProps = IconProps & { hoverColor?: IconProps['color'] }
export type GeneratedIcon = React.ForwardRefExoticComponent<
  GeneratedIconProps & React.RefAttributes<Svg>
>

const getSize = <Val extends SpecificTokens | number>(val: Val): { width: Val; height: Val } => ({
  width: val,
  height: val,
})

// used by our usePropsAndStyle to resolve a variant
const IconFrame = styled(Stack, {
  variants: {
    size: {
      '...': getSize,
    },
  },
})

export function createIcon({
  name,
  getIcon,
  defaultFill,
}: {
  name: string
  getIcon: (props: CreateIconGetIconProps) => JSX.Element
  defaultFill?: string
}): readonly [GeneratedIcon, GeneratedIcon] {
  const Icon = forwardRef<Svg, GeneratedIconProps>(
    ({ color, hoverColor: hoverColorProp, ...propsIn }, ref) => {
      const [hover, setHover] = useState(false)
      const renderColor = color ?? defaultFill ?? (isWeb ? 'currentColor' : undefined)
      const hoverColor = hoverColorProp ?? renderColor

      const [props, style] = usePropsAndStyle<IconUsePropsAndStyleInput>(
        {
          size: '$icon.8',
          strokeWidth: 8,
          ...propsIn,
          color: hover ? hoverColor : renderColor,
        },
        {
          resolveValues: 'value',
          forComponent: IconFrame,
        },
      )

      const mergedForSvg = {
        ref,
        ...props,
        style,
      }
      const svgProps = sanitizeTamaguiPropsForSvg(
        omitNullIconColorForSvg(omitWebNonDomKeysForSvg(mergedForSvg)) as Record<string, unknown>,
      ) as CreateIconGetIconProps

      const comp = propsIn.Component
        ? createElement(propsIn.Component, svgProps)
        : getIcon(svgProps)

      // Only enabled on web because mobile doesn't support hover events
      // It is also optional because it breaks some layouts
      if (isWeb && hoverColorProp) {
        return (
          <View onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)}>
            {comp}
          </View>
        )
      }

      return comp
    },
  )

  Icon.displayName = name

  const IconPlain = forwardRef<Svg, IconProps>((props, ref) => {
    return getIcon(
      sanitizeTamaguiPropsForSvg(
        omitNullIconColorForSvg(
          omitWebNonDomKeysForSvg({
            ...props,
            ref,
          }),
        ) as Record<string, unknown>,
      ) as CreateIconGetIconProps,
    )
  })

  IconPlain.displayName = name

  const AnimatedIconPlain = withAnimated(IconPlain)

  const AnimatedIcon = forwardRef<Svg, IconProps>((props: IconProps, ref) => (
    // Reanimated `propTypes` / style validators disagree with `ComponentType<CreateIconGetIconProps>`.
    // @ts-expect-error TS2322 — runtime props match `getIcon` / `Svg` pass-through
    <Icon ref={ref} {...props} Component={AnimatedIconPlain} />
  ))

  AnimatedIcon.displayName = `Animated${name}`

  return [Icon, AnimatedIcon] as const
}
