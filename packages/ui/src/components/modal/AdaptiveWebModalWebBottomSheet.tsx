import { RemoveScroll } from '@tamagui/remove-scroll'
import {
  type ComponentProps,
  type ComponentType,
  type FunctionComponent,
  useCallback,
  useEffect,
  useRef,
  useState,
  type TransitionEvent,
} from 'react'
import { DimensionValue } from 'react-native'
import { Sheet, useIsTouchDevice } from 'tamagui'
import { Flex, FlexProps } from 'ui/src/components/layout'
import type { WebBottomSheetProps } from 'ui/src/components/modal/AdaptiveWebModal.types'
import { WEB_MODAL_EXIT_FALLBACK_MS } from 'ui/src/components/modal/adaptiveWebModalConstants'
import { INTERFACE_NAV_HEIGHT, zIndexes } from 'ui/src/theme'
import { isInterface } from 'utilities/src/platform'

/** Tamagui `Sheet.Frame` props omit web-only `onTransitionEnd`; runtime supports it on the underlying DOM view. */
type SheetFrameProps = ComponentProps<typeof Sheet.Frame> & {
  onTransitionEnd?: (event: TransitionEvent) => void
}

const SheetFrame: ComponentType<SheetFrameProps> = Sheet.Frame as ComponentType<SheetFrameProps>

function WebBottomSheetInner(props: WebBottomSheetProps): JSX.Element | null {
  const {
    isOpen,
    onClose,
    children,
    gap,
    detachedHorizontalMargins,
    hideHandlebar,
    onExitAnimationComplete,
    isDismissible = true,
    ...rest
  } = props
  const isTouchDevice = useIsTouchDevice()
  const [isHandlePressed, setHandlePressed] = useState(false)
  const exitFiredRef = useRef(false)
  const exitFallbackRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // WEB-6258 (https://linear.app/uniswap/issue/WEB-6258): On web, Sheet must not be in the tree on initial load or it won't render when opened.
  // Defer mounting until after client hydration, then only mount Sheet subtree after first open so the first open mounts with open=true.
  const [mounted, setMounted] = useState(false)
  const [hasBeenOpened, setHasBeenOpened] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  useEffect(() => {
    if (isOpen) {
      setHasBeenOpened(true)
    }
  }, [isOpen])

  // Chrome a11y: RemoveScroll / modal may set `aria-hidden` on an ancestor while focus stays in a
  // background input → "Blocked aria-hidden..." and flaky behavior. Blur after paint when trapped.
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') {
      return undefined
    }
    const id = window.setTimeout(() => {
      const el = document.activeElement
      if (!(el instanceof HTMLElement)) {
        return
      }
      let p: HTMLElement | null = el
      while (p) {
        if (p.getAttribute('aria-hidden') === 'true') {
          el.blur()
          return
        }
        p = p.parentElement
      }
    }, 0)
    return (): void => {
      window.clearTimeout(id)
    }
  }, [isOpen])

  const handleClose = useCallback(
    (open: boolean) => {
      if (!open && onClose) {
        onClose()
      }
    },
    [onClose],
  )

  const fireExitComplete = useCallback(() => {
    if (exitFiredRef.current || !onExitAnimationComplete) {
      return
    }
    exitFiredRef.current = true
    if (exitFallbackRef.current) {
      clearTimeout(exitFallbackRef.current)
      exitFallbackRef.current = null
    }
    onExitAnimationComplete()
  }, [onExitAnimationComplete])

  useEffect(() => {
    if (!onExitAnimationComplete) {
      return undefined
    }
    if (isOpen) {
      exitFiredRef.current = false
      if (exitFallbackRef.current) {
        clearTimeout(exitFallbackRef.current)
        exitFallbackRef.current = null
      }
      return undefined
    }
    exitFiredRef.current = false
    exitFallbackRef.current = setTimeout(() => {
      fireExitComplete()
    }, WEB_MODAL_EXIT_FALLBACK_MS)
    return (): void => {
      if (exitFallbackRef.current) {
        clearTimeout(exitFallbackRef.current)
        exitFallbackRef.current = null
      }
    }
  }, [isOpen, onExitAnimationComplete, fireExitComplete])

  const onFrameTransitionEnd = useCallback(
    (e: TransitionEvent) => {
      if (!onExitAnimationComplete || isOpen || exitFiredRef.current) {
        return
      }
      if (e.target !== e.currentTarget) {
        return
      }
      if (!['opacity', 'transform'].includes(e.propertyName)) {
        return
      }
      fireExitComplete()
    },
    [isOpen, onExitAnimationComplete, fireExitComplete],
  )

  const sheetOverrideStyles: FlexProps = {
    ...(rest as FlexProps),
    width: '100%',
    maxWidth: '100%',
    minWidth: '100%',
    ...(detachedHorizontalMargins
      ? {
          mx: '$spacing12',
          maxWidth: 'calc(100% - 24px)',
          width: 'calc(100% - 24px)',
          alignSelf: 'center',
        }
      : {}),
  }

  const sheetHeightStyles: FlexProps = {
    flex: 1,
    height: rest.$sm?.['$platform-web']?.height as DimensionValue,
    maxHeight: isInterface
      ? `calc(100vh - ${INTERFACE_NAV_HEIGHT}px)`
      : ((rest.$sm?.['$platform-web']?.maxHeight ?? '100dvh') as DimensionValue),
  }

  // Mount on first open without waiting for `hasBeenOpened`'s useEffect (second paint). Narrow
  // viewports (e.g. DevTools docked) use this for AccountDrawer; otherwise first toggle can stay visually closed.
  if (!mounted || (!hasBeenOpened && !isOpen)) {
    return null
  }

  return (
    <RemoveScroll enabled={isOpen}>
      <Sheet
        modal
        animation="200ms"
        dismissOnOverlayPress={isDismissible}
        dismissOnSnapToBottom={isDismissible}
        disableDrag={isTouchDevice && !isHandlePressed}
        open={isOpen}
        snapPointsMode="fit"
        zIndex={zIndexes.modal}
        onOpenChange={handleClose}
      >
        <SheetFrame
          borderBottomWidth="$none"
          borderColor="$surface3"
          borderTopLeftRadius="$rounded16"
          borderTopRightRadius="$rounded16"
          borderWidth="$spacing1"
          px="$spacing8"
          zIndex={zIndexes.modal}
          onTransitionEnd={onFrameTransitionEnd}
          {...sheetOverrideStyles}
          {...sheetHeightStyles}
        >
          {!hideHandlebar ? (
            <Sheet.Handle
              backgroundColor="$transparent"
              justifyContent="center"
              m={0}
              pb="$spacing16"
              pt="$spacing8"
              width="100%"
              onMouseDown={() => setHandlePressed(true)}
              onMouseUp={() => setHandlePressed(false)}
            >
              <Flex backgroundColor="$neutral3" height="$spacing4" width="$spacing32" borderRadius="$roundedFull" />
            </Sheet.Handle>
          ) : null}
          <Flex
            gap={gap}
            $platform-web={{ overflow: 'auto', overscrollBehavior: 'contain' }}
            {...sheetHeightStyles}
          >
            {children}
          </Flex>
        </SheetFrame>
        <Sheet.Overlay
          animation="lazy"
          backgroundColor="$scrim"
          enterStyle={{ opacity: 0 }}
          exitStyle={{ opacity: 0 }}
          zIndex={zIndexes.modalBackdrop}
          $platform-web={{ overscrollBehavior: 'contain' }}
        />
      </Sheet>
    </RemoveScroll>
  )
}

export const WebBottomSheet: FunctionComponent<WebBottomSheetProps> = WebBottomSheetInner
