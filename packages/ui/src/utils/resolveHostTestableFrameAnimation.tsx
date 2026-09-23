import { useEffect, useRef, type ReactNode } from 'react'
import { Platform } from 'react-native'
import type { XStackProps } from 'tamagui'
import { Flex } from 'ui/src/components/layout/Flex'
import { coalesceTestIdProps, getHostTestId } from 'ui/src/utils/coalesceTestIdProps'

export const DEFAULT_BUTTON_ANIMATION = 'fast' as const satisfies NonNullable<
  XStackProps['animation']
>

type ButtonFrameAnimation = XStackProps['animation']

const isWebPlatform = Platform.OS === 'web'

/**
 * Tamagui's animation driver toggles a different hook graph when `"animation" in props` changes
 * (see Tamagui Animations docs: keep the prop for the component lifetime; disable with
 * `null` / `false` rather than omitting the key).
 */
export function resolveStableButtonFrameAnimation(
  animationForFrame: ButtonFrameAnimation | undefined,
): ButtonFrameAnimation {
  return animationForFrame === undefined ? DEFAULT_BUTTON_ANIMATION : animationForFrame
}

/**
 * Spread onto Tamagui button frames. Always includes `animation` so the driver hook graph
 * stays stable across renders (never omit the key).
 */
export function getButtonFrameAnimationProps(
  animationForFrame: ButtonFrameAnimation | undefined,
): { animation: ButtonFrameAnimation } {
  return { animation: resolveStableButtonFrameAnimation(animationForFrame) }
}

/**
 * Coalesce host test ids onto `testID`, then resolve a stable frame `animation`.
 * Explicit caller `animation` (including `null` / `false` to disable) is preserved;
 * otherwise {@link DEFAULT_BUTTON_ANIMATION}.
 *
 * On web, `testID` is stripped from the animated frame and returned as `hostTestId` for
 * {@link HostTestableButtonShell} (plain Flex → DOM `data-testid`). On native, `testID`
 * stays on the frame for RNTL.
 */
export function resolveHostTestableButtonFrameProps(incomingProps: object): {
  frameProps: Record<string, unknown>
  hostTestId: string | undefined
  animationForFrame: ButtonFrameAnimation
} {
  const incoming = incomingProps as Record<string, unknown>
  const frameProps = coalesceTestIdProps(incomingProps) as Record<string, unknown>
  delete frameProps.animation

  const hostTestId = getHostTestId(frameProps)
  if (isWebPlatform && hostTestId) {
    delete frameProps.testID
  }

  const animationForFrame: ButtonFrameAnimation =
    'animation' in incoming && incoming.animation !== undefined
      ? (incoming.animation as ButtonFrameAnimation)
      : DEFAULT_BUTTON_ANIMATION

  return { frameProps, hostTestId, animationForFrame }
}

/**
 * Web-only: mounts Playwright host ids on a plain Flex so DOM `data-testid` is stable while
 * the animated button frame always keeps an `animation` prop (Rules of Hooks).
 * Native no-ops — `testID` remains on the frame.
 *
 * `disabled` must be mirrored on this host: web `testID` lives here, not on the animated
 * frame, so Playwright `toBeEnabled()` / a11y would otherwise treat a loading Send CTA as
 * clickable while Tamagui still blocks `onPress` on the inner frame.
 *
 * Playwright only honors `aria-disabled` for roles that support it (e.g. `button`). A bare
 * Flex `div` keeps `isEnabled() === true` even with `aria-disabled="true"` — set `role="button"`
 * when disabled so `toBeEnabled` / `toBeDisabled` match the host contract used by Send E2E.
 *
 * Enabled hosts also forward host-target clicks to the nested button: `getByTestId(...).click()`
 * (Playwright / RTL) lands on this Flex, not the animated frame — without forwarding, Connect /
 * Review CTAs appear clickable but never fire `onPress`.
 */
export function HostTestableButtonShell({
  hostTestId,
  fill = true,
  disabled = false,
  children,
}: {
  hostTestId: string | undefined
  fill?: boolean
  disabled?: boolean
  children: ReactNode
}): JSX.Element {
  const hostRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    if (!isWebPlatform || !hostTestId || disabled) {
      return undefined
    }
    const node = hostRef.current
    if (!node) {
      return undefined
    }

    const onHostClick = (event: MouseEvent): void => {
      if (event.target !== node) {
        return
      }
      const inner = node.querySelector<HTMLElement>(
        'button:not([disabled]), [role="button"]:not([aria-disabled="true"])',
      )
      inner?.click()
    }

    node.addEventListener('click', onHostClick)
    return (): void => {
      node.removeEventListener('click', onHostClick)
    }
  }, [hostTestId, disabled])

  if (!isWebPlatform || !hostTestId) {
    return <>{children}</>
  }

  return (
    <Flex
      ref={hostRef as never}
      testID={hostTestId}
      width={fill ? '100%' : 'fit-content'}
      alignSelf={fill ? 'stretch' : undefined}
      {...(disabled
        ? {
            role: 'button',
            'aria-disabled': true,
            // Prevent hit-testing the host while the inner frame is non-actionable.
            pointerEvents: 'none',
            cursor: 'default',
            userSelect: 'none',
          }
        : {})}
    >
      {children}
    </Flex>
  )
}
