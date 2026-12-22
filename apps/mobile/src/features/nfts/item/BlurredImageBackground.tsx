import { BlurView } from 'expo-blur'
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Flex } from 'ui/src'
import { NFTViewer } from 'wallet/src/features/images/NFTViewer'

/**
 * Renders a blurred image background combined with a color overlay for a given image uri.
 */
export const BlurredImageBackground = ({
  backgroundColor,
  imageUri,
}: {
  backgroundColor: string
  imageUri: string | undefined
}): JSX.Element => {
  return (
    <View style={StyleSheet.absoluteFill}>
      {imageUri ? (
        <Flex
          alignItems="center"
          animation="fast"
          animateEnter="fadeIn"
          justifyContent="center"
          overflow="hidden"
          style={StyleSheet.absoluteFill}
        >
          <NFTViewer squareGridView uri={imageUri} />
        </Flex>
      ) : null}
      <BlurView intensity={99} style={StyleSheet.absoluteFill} />
      <Flex opacity={0.8} style={[StyleSheet.absoluteFill, { backgroundColor }]} />
    </View>
  )
}
