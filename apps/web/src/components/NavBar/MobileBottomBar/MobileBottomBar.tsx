import type { ComponentProps } from 'react'
import { Z_INDEX } from 'theme/zIndex'
import { Flex, styled } from 'ui/src'

const MOBILE_BAR_MAX_HEIGHT = 100 // ensure that it's translated out of view on scroll

/**
 * No `animation` preset on this frame: Tamagui's animated path drops `data-testid` on web (WEB-4800).
 * Use a plain CSS transition for `bottom` when `hide` toggles.
 */
const MobileBottomBarFrame = styled(Flex, {
  zIndex: Z_INDEX.dropdown,
  position: 'fixed' as any,
  bottom: 0,
  right: 0,
  left: 0,
  justifyContent: 'space-between',
  gap: '$gap8',
  width: '100%',
  maxHeight: MOBILE_BAR_MAX_HEIGHT,
  backdropFilter: 'blur(4px)',
  mask: 'linear-gradient(to bottom, transparent, $surface1 15%)',
  py: '$padding12',
  px: '$padding16',
  display: 'none',
  $xl: {
    display: 'block',
  },
  '$platform-web': {
    transition: 'bottom 0.22s ease-out',
  },
  variants: {
    hide: {
      true: {
        bottom: `-${MOBILE_BAR_MAX_HEIGHT}px !important`,
      },
      false: {
        bottom: 0,
      },
    },
  } as const,
})

type MobileBottomBarProps = ComponentProps<typeof MobileBottomBarFrame> & {
  /** Maps to `data-testid` on the outer bar (E2E / a11y tooling). */
  testID?: string
}

export function MobileBottomBar({ testID, ...props }: MobileBottomBarProps) {
  return (
    <MobileBottomBarFrame
      {...props}
      {...(testID ? ({ 'data-testid': testID } satisfies Record<string, string>) : {})}
    />
  )
}
