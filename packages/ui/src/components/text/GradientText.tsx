import { PropsWithChildren, useMemo } from 'react'
import { GetProps, useTheme } from 'tamagui'
import type { LinearGradientProps } from 'tamagui/linear-gradient'
import { Text } from 'ui/src/components/text/Text'
import { buildLinearGradientCssBackground } from 'ui/src/components/text/utils/buildLinearGradientCssBackground'
import { normalizeColor } from 'ui/src/tamagui/normalizeColor'

export type GradientTextProps = PropsWithChildren<
  GetProps<typeof Text> & { gradient: LinearGradientProps }
>

export function GradientText({ gradient, children, ...props }: GradientTextProps): JSX.Element {
  const theme = useTheme()
  const { colors: rawColors, locations, start, end } = gradient

  const resolvedColors = useMemo(() => {
    return (
      rawColors?.map((c) => {
        const fromTheme = theme[c as keyof typeof theme]?.get('web') as string | undefined
        return (fromTheme ?? c) as string
      }) ?? ['#000000', '#ffffff']
    )
  }, [rawColors, theme])

  const normalizedColors = useMemo(
    () => resolvedColors.map((c) => String(normalizeColor(c) ?? c)),
    [resolvedColors],
  )

  const backgroundImage = useMemo(
    () => buildLinearGradientCssBackground(normalizedColors, locations, start, end),
    [normalizedColors, locations, start, end],
  )

  const fallbackColor = normalizedColors[0] ?? '#000000'

  return (
    <Text
      {...props}
      color="$transparent"
      style={[
        {
          backgroundImage,
          WebkitBackgroundClip: 'text',
          backgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          color: fallbackColor,
        },
        props.style,
      ]}
    >
      {children}
    </Text>
  )
}
