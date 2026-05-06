import type { XStackProps } from 'tamagui'
import { coalesceTestIdProps, getHostTestId } from 'ui/src/utils/coalesceTestIdProps'

const DEFAULT_BUTTON_ANIMATION = 'fast' as const satisfies NonNullable<XStackProps['animation']>

type ButtonFrameAnimation = XStackProps['animation']

/**
 * Tamagui treats `"animation" in props` as animated and may not surface `testID` on the DOM
 * host. When a host test id is present and the caller did not set `animation`, omit the
 * `animation` key and use {@link DEFAULT_BUTTON_ANIMATION} otherwise.
 */
export function resolveHostTestableButtonFrameProps(incomingProps: object): {
  frameProps: Record<string, unknown>
  animationForFrame: ButtonFrameAnimation | undefined
} {
  const incoming = incomingProps as Record<string, unknown>
  const frameProps = coalesceTestIdProps(incomingProps) as Record<string, unknown>
  const hostTestId = getHostTestId(frameProps)
  delete frameProps.animation

  const animationForFrame: ButtonFrameAnimation | undefined = (
    'animation' in incoming ? incoming.animation : hostTestId ? undefined : DEFAULT_BUTTON_ANIMATION
  ) as ButtonFrameAnimation | undefined

  return { frameProps, animationForFrame }
}
