import React from 'react'
import { useAnimatedStyle, withTiming } from 'react-native-reanimated'
import { ColorTokens, FlexReanimated, Text } from 'ui/src'

export const BANNER_HEIGHT = 45

type BottomBannerProps = {
  text: string
  icon?: JSX.Element
  backgroundColor?: ColorTokens
  translateY?: number
}

export function BottomBanner({ text, icon, backgroundColor, translateY }: BottomBannerProps): JSX.Element {
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      {
        // need to check for undefined since 0 is falsy
        translateY: withTiming(translateY !== undefined ? -1 * translateY : -1 * BANNER_HEIGHT, {
          duration: 200,
        }),
      },
    ],
  }))

  return (
    <FlexReanimated
      row
      alignContent="center"
      alignItems="center"
      alignSelf="stretch"
      animation="fast"
      animateEnterExit="fadeInOut"
      backgroundColor={backgroundColor ? backgroundColor : '$accent1'}
      borderColor="$surface3"
      borderRadius="$rounded8"
      borderWidth="$spacing1"
      bottom={0}
      gap="$spacing12"
      height={BANNER_HEIGHT}
      justifyContent="flex-start"
      left={0}
      mx="$spacing12"
      p="$spacing8"
      position="absolute"
      right={0}
      style={animatedStyle}
      zIndex="$modal"
    >
      {icon}
      <Text variant="body2">{text}</Text>
    </FlexReanimated>
  )
}
