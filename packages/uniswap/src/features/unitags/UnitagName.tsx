import { Flex, FlexProps, Text, TextProps } from 'ui/src'
import { Unitag } from 'ui/src/components/icons/Unitag'
import { fonts, spacing } from 'ui/src/theme'
import { UNITAG_SUFFIX } from 'uniswap/src/features/unitags/constants'
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime'

function shouldOmitUnitagEnterExitAnimation(): boolean {
  return isUnitTestRuntime() && process.env.UI_JEST_USE_NOOP_TAMAGUI_ANIMATIONS === '1'
}

export function UnitagName({
  name,
  opacity = 1,
  animateText = false,
  animateIcon = false,
  displayIconInline = false,
  displayUnitagSuffix,
  textProps,
}: {
  name?: string
  opacity?: number
  animateText?: boolean
  animateIcon?: boolean
  displayIconInline?: boolean
  displayUnitagSuffix?: boolean
  textProps?: TextProps
}): JSX.Element {
  const omitAnimation = shouldOmitUnitagEnterExitAnimation()

  const iconContainerProps: FlexProps = displayIconInline
    ? {}
    : {
        position: 'absolute',
        right: -spacing.spacing24,
        top: -spacing.spacing4,
      }

  return (
    <Flex
      row
      alignSelf="center"
      animation={omitAnimation ? undefined : 'lazy'}
      enterStyle={omitAnimation || !animateText ? undefined : { opacity: 0 }}
      exitStyle={omitAnimation || !animateText ? undefined : { opacity: 0 }}
      opacity={opacity}
      alignItems="center"
    >
      <Text
        color="$neutral1"
        fontFamily="$heading"
        fontWeight={fonts.heading2.fontWeight}
        lineHeight={fonts.heading2.lineHeight}
        {...textProps}
      >
        {name}
      </Text>
      {displayUnitagSuffix && (
        <Text
          color="$neutral2"
          fontFamily="$heading"
          fontWeight={fonts.heading2.fontWeight}
          lineHeight={fonts.heading2.lineHeight}
          {...textProps}
        >
          {UNITAG_SUFFIX}
        </Text>
      )}
      <Flex
        {...iconContainerProps}
        row
        animation={omitAnimation ? undefined : 'lazy'}
        ml="$spacing4"
        enterStyle={omitAnimation || !animateIcon ? undefined : { opacity: 0, scale: 0.8, x: 20 }}
        exitStyle={omitAnimation || !animateIcon ? undefined : { opacity: 0, scale: 0.8, x: -20 }}
      >
        <Unitag size="$icon.24" />
      </Flex>
    </Flex>
  )
}
