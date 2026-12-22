import type { ComponentProps, HTMLAttributes } from 'react'
import { useEffect } from 'react'
import { Flex, styled } from 'ui/src'
import { useDeviceDimensions } from 'ui/src/hooks/useDeviceDimensions'
import { breakpoints, zIndexes } from 'ui/src/theme'

/**
 * Full-viewport scrim (modal backdrop–style) on Tamagui `Flex`.
 * Uses window width vs `$maxWidth` (default `breakpoints.md`) so behavior matches the former
 * `max-width` media query. Not `Dialog.Overlay`: callers are outside `Dialog` (e.g. sheets, swap chrome).
 */
const ScrimFrame = styled(Flex, {
  overflow: 'hidden',
  backgroundColor: '$scrim',
  '$platform-web': {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
    transition: 'opacity 250ms ease-in-out',
  },
})

/** Tamagui `Flex` typings omit DOM `onClick`; callers use web handlers on this overlay. */
type ScrimProps = Omit<
  ComponentProps<typeof ScrimFrame>,
  'opacity' | 'pointerEvents' | 'zIndex'
> & {
  $open: boolean
  $maxWidth?: number
  $zIndex?: number
} & Pick<
  HTMLAttributes<HTMLDivElement>,
  'onClick' | 'onKeyDown' | 'onPointerDown' | 'role' | 'tabIndex' | 'id' | 'className' | 'style' | 'children'
> & {
  'data-testid'?: string
}

export function Scrim({ $open, $maxWidth, $zIndex, ...rest }: ScrimProps) {
  const { fullWidth: width } = useDeviceDimensions()
  const threshold = $maxWidth ?? breakpoints.md
  const isCompact = width <= threshold
  const visible = isCompact && $open

  useEffect(() => {
    if (width < breakpoints.md && $open) {
      document.body.style.overflow = 'hidden'
    }
    return () => {
      document.body.style.overflow = 'visible'
    }
  }, [$open, width])

  return (
    <ScrimFrame
      aria-hidden={!visible}
      opacity={visible ? 1 : 0}
      pointerEvents={visible ? 'auto' : 'none'}
      zIndex={$zIndex ?? zIndexes.modalBackdrop}
      {...rest}
    />
  )
}
