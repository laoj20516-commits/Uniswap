import type { AnimateProps } from 'react-native-reanimated'
import type { GetProps } from 'tamagui'
import { withAnimated } from 'ui/src/components/factories/animated'
import { TextFrame } from 'ui/src/components/text/Text'

export type AnimatedTextProps = AnimateProps<GetProps<typeof TextFrame>>

export const AnimatedText = withAnimated(TextFrame)
