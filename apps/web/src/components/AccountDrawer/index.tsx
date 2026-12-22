import { InterfaceEventName } from 'uniswap/src/features/telemetry/events'
import DefaultMenu from 'components/AccountDrawer/DefaultMenu'
import { useAccountDrawer } from 'components/AccountDrawer/MiniPortfolio/hooks'
import { Web3StatusRef } from 'components/Web3Status'
import { useAccount } from 'hooks/useAccount'
import useDisableScrolling from 'hooks/useDisableScrolling'
import { useIsUniExtensionConnected } from 'hooks/useIsUniExtensionConnected'
import { useOnClickOutside } from 'hooks/useOnClickOutside'
import usePrevious from 'hooks/usePrevious'
import { useAtom } from 'jotai'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { ChevronsRight } from 'react-feather'
import { transitions } from 'theme/styles'
import { isWebAuthnCeremonyInProgress } from 'uniswap/src/features/passkey/passkey'
import {
  AnimatePresence,
  Flex,
  FlexProps,
  RemoveScroll,
  TouchableArea,
  WebBottomSheet,
  styled,
  useMedia,
  useScrollbarStyles,
  useShadowPropsMedium,
  useSporeColors,
} from 'ui/src'
import { blurActiveElementBeforeOverlay } from 'ui/src/components/modal/blurActiveElementBeforeOverlay'
import { useBlurFocusUnderAriaHiddenAncestor } from 'ui/src/components/modal/useBlurFocusUnderAriaHiddenAncestor'
import { INTERFACE_NAV_HEIGHT, zIndexes } from 'ui/src/theme'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { isMobileWeb } from 'utilities/src/platform'

const DRAWER_SPECS = {
  WIDTH_XL: '390px',
  WIDTH: '320px',
  MARGIN: '8px',
  OFFSET: '10px',
}

const MODAL_WIDTH = '368px'

const AccountDrawerScrollWrapper = styled(Flex, {
  '$platform-web': {
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehavior: 'contain',
  },
  borderRadius: '$rounded20',
})

const ExtensionContainerStyles: FlexProps = {
  height: 'auto',
  width: MODAL_WIDTH,
  right: '$spacing12',
  top: INTERFACE_NAV_HEIGHT,
} as const

const Container = styled(Flex, {
  height: '100%',
  '$platform-web': { position: 'fixed' },
  // Align below sticky nav (was MARGIN-only → drawer sat under INTERFACE_NAV_HEIGHT bar and looked “broken”)
  top: INTERFACE_NAV_HEIGHT,
  right: '0',
  zIndex: zIndexes.modal,
  variants: {
    open: {
      true: { right: DRAWER_SPECS.MARGIN },
    },
    isUniExtensionConnected: {
      true: ExtensionContainerStyles,
      false: {
        width: DRAWER_SPECS.WIDTH_XL,
        maxWidth: DRAWER_SPECS.WIDTH_XL,
      },
    },
  },
})

const sharedContainerStyles: FlexProps = {
  borderRadius: '$rounded12',
  backgroundColor: '$surface1',
  borderWidth: '$spacing1',
  borderColor: '$surface3',
} as const

const DropdownContainer = styled(Flex, {
  ...sharedContainerStyles,
  maxHeight: `calc(100vh - ${INTERFACE_NAV_HEIGHT + 16}px)`,
  borderRadius: '$rounded20',
  animation: 'fastHeavy',
  transformOrigin: 'right top',
  enterStyle: { opacity: 0, transform: [{ scale: 0.98 }] },
  exitStyle: { opacity: 0, transform: [{ scale: 0.98 }] },
})

const SideDrawerContainer = styled(Flex, {
  ...sharedContainerStyles,
  mr: `-${DRAWER_SPECS.WIDTH_XL}`,
  transition: `margin-right ${transitions.duration.medium}`,
  width: DRAWER_SPECS.WIDTH_XL,
  maxWidth: DRAWER_SPECS.WIDTH_XL,
  $xl: {
    mr: `-${DRAWER_SPECS.WIDTH}`,
    width: DRAWER_SPECS.WIDTH,
    maxWidth: DRAWER_SPECS.WIDTH,
  },
  variants: {
    open: {
      true: {
        mr: 8,
        $xl: { mr: 8 },
      },
    },
  },
})

const CloseDrawer = styled(Flex, {
  animation: 'fast',
  opacity: 0.6,
  height: '100%',
  p: '$spacing24',
  pl: '$spacing12',
  pr: `calc(18px + ${DRAWER_SPECS.OFFSET})`,
  borderTopLeftRadius: '$rounded20',
  borderBottomLeftRadius: '$rounded20',
  borderTopRightRadius: '$none',
  borderBottomRightRadius: '$none',
  '$group-hover': {
    x: '$spacing8',
    backgroundColor: 'rgba(153,161,189,0.08)',
  },
})

type AccountDrawerProps = {
  isOpen: boolean
  onClose: () => void
  children: JSX.Element | JSX.Element[]
}

function AccountDropdown({ isOpen, onClose, children }: AccountDrawerProps) {
  const shadowProps = useShadowPropsMedium()
  const scrollbarStyles = useScrollbarStyles()
  const modalRef = useRef<HTMLDivElement>(null)
  const [web3StatusRef] = useAtom(Web3StatusRef)

  useOnClickOutside(
    modalRef,
    () => {
      if (isWebAuthnCeremonyInProgress()) {
        return
      }
      onClose()
    },
    // Prevents quick close & re-open when tapping the Web3Status
    // stopPropagation does not work here
    web3StatusRef ? [web3StatusRef] : [],
  )
  return (
    <AnimatePresence>
      {isOpen && (
        <DropdownContainer
          ref={modalRef}
          animation="fastHeavy"
          {...shadowProps}
          style={scrollbarStyles}
          $platform-web={{ overflow: 'auto' }}
        >
          {children}
        </DropdownContainer>
      )}
    </AnimatePresence>
  )
}

function AccountSideDrawer({ isOpen, onClose, children }: AccountDrawerProps) {
  const colors = useSporeColors()
  const scrollbarStyles = useScrollbarStyles()
  const accountDrawer = useAccountDrawer()
  const shadowProps = useShadowPropsMedium()
  const wasAccountDrawerOpen = usePrevious(accountDrawer.isOpen)
  const scrollRef = useRef<HTMLDivElement>(null)

  const handleCloseDrawerPress = useCallback(() => {
    if (isWebAuthnCeremonyInProgress()) {
      return
    }
    sendAnalyticsEvent(InterfaceEventName.MINI_PORTFOLIO_TOGGLED, { type: 'close' })
    onClose()
  }, [onClose])

  useEffect(() => {
    if (wasAccountDrawerOpen && !accountDrawer.isOpen) {
      const scrollContainer = scrollRef.current
      if (!scrollContainer) {
        return
      }
      // Runtime hardening: some environments don't implement Element.scrollTo.
      if (typeof scrollContainer.scrollTo === 'function') {
        scrollContainer.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        scrollContainer.scrollTop = 0
      }
    }
  }, [accountDrawer, wasAccountDrawerOpen])

  return (
    <Flex row height={`calc(100% - 2 * ${DRAWER_SPECS.MARGIN})`}>
      {isOpen && (
        <TouchableArea
          group
          zIndex={zIndexes.background}
          width={60}
          testID="close-account-drawer"
          onPress={handleCloseDrawerPress}
        >
          <CloseDrawer>
            <ChevronsRight color={colors.neutral2.val} size={24} />
          </CloseDrawer>
        </TouchableArea>
      )}
      <SideDrawerContainer open={isOpen} {...shadowProps}>
        {/* id used for child InfiniteScrolls to reference when it has reached the bottom of the component */}
        <AccountDrawerScrollWrapper
          ref={scrollRef}
          style={scrollbarStyles}
          id="wallet-dropdown-scroll-wrapper"
          height="100%"
        >
          {children}
        </AccountDrawerScrollWrapper>
      </SideDrawerContainer>
    </Flex>
  )
}

function Drawer({ children }: { children: JSX.Element | JSX.Element[] }) {
  const accountDrawer = useAccountDrawer()
  const isUniExtensionConnected = useIsUniExtensionConnected()
  const media = useMedia()
  const isAccountConnected = useAccount().isConnected
  const [web3StatusRef] = useAtom(Web3StatusRef)
  const containerRef = useRef<HTMLDivElement>(null)
  const wasAccountDrawerOpen = usePrevious(accountDrawer.isOpen)

  useEffect(() => {
    if (typeof document === 'undefined' || !wasAccountDrawerOpen || accountDrawer.isOpen) {
      return undefined
    }

    const activeElement = document.activeElement
    const drawerContainer = containerRef.current
    if (!(activeElement instanceof HTMLElement) || !drawerContainer?.contains(activeElement)) {
      return undefined
    }

    const trigger = web3StatusRef?.current
    if (trigger && typeof trigger.focus === 'function') {
      trigger.focus()
      return undefined
    }

    activeElement.blur()
    return undefined
  }, [accountDrawer.isOpen, wasAccountDrawerOpen, web3StatusRef])

  if (media.md) {
    return (
      <WebBottomSheet
        data-testid="account-drawer"
        isOpen={accountDrawer.isOpen}
        onClose={accountDrawer.close}
      >
        {children}
      </WebBottomSheet>
    )
  } else if (!isUniExtensionConnected && isAccountConnected) {
    return (
      <Container
        ref={containerRef}
        data-testid="account-drawer"
        pointerEvents={accountDrawer.isOpen ? 'auto' : 'none'}
      >
        <AccountSideDrawer isOpen={accountDrawer.isOpen} onClose={accountDrawer.close}>
          {children}
        </AccountSideDrawer>
      </Container>
    )
  } else {
    return (
      <Container
        ref={containerRef}
        data-testid="account-drawer"
        isUniExtensionConnected
        pointerEvents={accountDrawer.isOpen ? 'auto' : 'none'}
      >
        <AccountDropdown isOpen={accountDrawer.isOpen} onClose={accountDrawer.close}>
          {children}
        </AccountDropdown>
      </Container>
    )
  }
}

function AccountDrawer() {
  const accountDrawer = useAccountDrawer()
  const [web3StatusRef] = useAtom(Web3StatusRef)
  const wasAccountDrawerOpen = usePrevious(accountDrawer.isOpen)

  // close on escape keypress
  useEffect(() => {
    const escapeKeyDownHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && accountDrawer.isOpen) {
        if (isWebAuthnCeremonyInProgress()) {
          return
        }
        event.preventDefault()
        accountDrawer.close()
      }
    }

    document.addEventListener('keydown', escapeKeyDownHandler)

    return () => {
      document.removeEventListener('keydown', escapeKeyDownHandler)
    }
  }, [accountDrawer])

  useDisableScrolling(accountDrawer.isOpen)

  // Chrome: Sheet.modal / overlays may aria-hide the swap form while #amount-input-in keeps focus.
  // Blur on open (layout) + schedule blur for late-applied aria-hidden (NavDropdown / modal stack pattern).
  useLayoutEffect(() => {
    if (accountDrawer.isOpen && !wasAccountDrawerOpen) {
      blurActiveElementBeforeOverlay()
    }
  }, [accountDrawer.isOpen, wasAccountDrawerOpen])
  useBlurFocusUnderAriaHiddenAncestor(accountDrawer.isOpen)

  useEffect(() => {
    if (typeof document === 'undefined' || !wasAccountDrawerOpen || accountDrawer.isOpen) {
      return undefined
    }

    const restoreFocus = () => {
      const activeElement = document.activeElement
      if (!(activeElement instanceof HTMLElement)) {
        return
      }

      const drawerRoots = Array.from(document.querySelectorAll('[data-testid="account-drawer"]'))
      const isFocusInsideDrawer = drawerRoots.some((node) => node.contains(activeElement))
      if (!isFocusInsideDrawer) {
        return
      }

      const trigger = web3StatusRef?.current
      if (trigger && typeof trigger.focus === 'function') {
        trigger.focus()
      } else {
        activeElement.blur()
      }
    }

    const raf = window.requestAnimationFrame(restoreFocus)
    return () => window.cancelAnimationFrame(raf)
  }, [accountDrawer.isOpen, wasAccountDrawerOpen, web3StatusRef])

  return (
    // Upstream AccountDrawer: RemoveScroll only on mobile web (CSS overflow via ui RemoveScroll).
    // Desktop drawer/dropdown must not aria-hide the page under a focused CTA.
    <RemoveScroll enabled={accountDrawer.isOpen && isMobileWeb}>
      <Drawer>
        <DefaultMenu />
      </Drawer>
    </RemoveScroll>
  )
}

export default AccountDrawer
