import React from 'react'
import { StyleProp, ViewStyle } from 'react-native'
import { Flex, FlexReanimated, Text } from 'ui/src'

interface PasswordErrorProps {
  errorText: string
  style?: StyleProp<ViewStyle>
}

export function PasswordError({ errorText, style }: PasswordErrorProps): JSX.Element {
  return (
    <FlexReanimated centered row gap="$spacing8" pt="$spacing12" px="$spacing8" style={style}>
      <Flex>
        <Text color="$statusCritical" variant="body3">
          {errorText}
        </Text>
      </Flex>
    </FlexReanimated>
  )
}
