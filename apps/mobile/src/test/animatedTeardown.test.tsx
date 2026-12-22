import { Text } from 'react-native'
import { render } from 'src/test/test-utils'
import { TouchableArea } from 'ui/src'

/**
 * RN `Animated` detaches values on unmount via `cancelAnimationFrame`, so a suite that used fake timers
 * used to tear down animated Tamagui trees with `global.cancelAnimationFrame is not a function`.
 * `jest-setup-after-env.js` re-binds animation frames alongside timers; this locks that behavior.
 */
describe('animated Tamagui teardown', () => {
  it('unmounts an animated TouchableArea after a suite used fake timers', () => {
    jest.useFakeTimers()
    const { unmount } = render(
      <TouchableArea animation="simple" testID="animated-touchable">
        <Text>animated</Text>
      </TouchableArea>,
    )

    expect(() => unmount()).not.toThrow()
  })
})
