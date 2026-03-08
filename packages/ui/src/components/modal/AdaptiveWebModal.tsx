import { RemoveScroll } from '@tamagui/remove-scroll'
import { PropsWithChildren, ReactNode, useCallback, useEffect, useState } from 'react'
import { DimensionValue } from 'react-native'
import { Adapt, Dialog, GetProps, Sheet, View, VisuallyHidden, styled, useIsTouchDevice, useMedia } from 'tamagui'
import { CloseIconProps, CloseIconWithHover } from 'ui/src/components/icons/CloseIconWithHover'
import { Flex, FlexProps } from 'ui/src/components/layout'
import { useScrollbarStyles } from 'ui/src/styles/ScrollbarStyles'
import { INTERFACE_NAV_HEIGHT, zIndexes } from 'ui/src/theme'
import { useShadowPropsShort } from 'ui/src/theme/shadows'
import { isInterface } from 'utilities/src/platform'

export const ADAPTIVE_MODAL_ANIMATION_DURATION = 200

export function ModalCloseIcon(props: CloseIconProps): JSX.Element {
  // hide close icon on bottom sheet on interface
  const sm = useMedia().sm
  const hideCloseIcon = isInterface && sm
  return hideCloseIcon ? <></> : <CloseIconWithHover {...props} />
}

export function WebBottomSheet({ isOpen, onClose, children, gap, ...rest }: ModalProps): JSX.Element | null {
  const isTouchDevice = useIsTouchDevice()
  const [isHandlePressed, setHandlePressed] = useState(false)

  // WEB-6258 (https://linear.app/uniswap/issue/WEB-6258): On web, Sheet must not be in the tree on initial load or it won't render when opened.
  // Defer mounting until after client hydration, then only mount Sheet subtree after first open so the first open mounts with open=true.
  const [mounted, setMounted] = useState(false)
  const [hasBeenOpened, setHasBeenOpened] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])
  useEffect(() => {
    if (isOpen) setHasBeenOpened(true)
  }, [isOpen])

  const handleClose = useCallback(
    (open: boolean) => {
      if (!open && onClose) {
        onClose()
      }
    },
    [onClose],
  )

  const sheetOverrideStyles: FlexProps = {
    ...(rest as FlexProps),
    width: '100%',
    maxWidth: '100%',
    minWidth: '100%',
  }

  const sheetHeightStyles: FlexProps = {
    flex: 1,
    height: rest.$sm?.['$platform-web']?.height as DimensionValue,
    maxHeight: isInterface
      ? `calc(100vh - ${INTERFACE_NAV_HEIGHT}px)`
      : ((rest.$sm?.['$platform-web']?.maxHeight ?? '100dvh') as DimensionValue),
  }

  if (!mounted || !hasBeenOpened) {
    return null
  }

  return (
    <RemoveScroll enabled={isOpen}>
      <Sheet
        dismissOnOverlayPress
        dismissOnSnapToBottom
        modal
        animation="200ms"
        disableDrag={isTouchDevice && !isHandlePressed}
        open={isOpen}
        snapPointsMode="fit"
        zIndex={zIndexes.modal}
        onOpenChange={handleClose}
      >
        <Sheet.Frame
          borderBottomWidth="$none"
          borderColor="$surface3"
          borderTopLeftRadius="$rounded16"
          borderTopRightRadius="$rounded16"
          borderWidth="$spacing1"
          px="$spacing8"
          zIndex={zIndexes.modal}
          {...sheetOverrideStyles}
          {...sheetHeightStyles}
        >
          <Sheet.Handle
            justifyContent="center"
            m={0}
            pb="$spacing16"
            pt="$spacing8"
            width="100%"
            backgroundColor="$transparent"
            onMouseDown={() => setHandlePressed(true)}
            onMouseUp={() => setHandlePressed(false)}
          >
            <Flex backgroundColor="$neutral3" height="$spacing4" width="$spacing32" borderRadius="$roundedFull" />
          </Sheet.Handle>
          <Flex gap={gap} $platform-web={{ overflow: 'auto' }} {...sheetHeightStyles}>
            {children}
          </Flex>
        </Sheet.Frame>
        <Sheet.Overlay
          animation="lazy"
          backgroundColor="$scrim"
          enterStyle={{ opacity: 0 }}
          exitStyle={{ opacity: 0 }}
          zIndex={zIndexes.modalBackdrop}
        />
      </Sheet>
    </RemoveScroll>
  )
}

const Overlay = styled(Dialog.Overlay, {
  animation: '300ms',
  backgroundColor: '$scrim',
  opacity: 0.5,
  enterStyle: { opacity: 0 },
  exitStyle: { opacity: 0 },
})

type ModalProps = GetProps<typeof View> &
  PropsWithChildren<{
    isOpen: boolean
    onClose?: () => void
    adaptToSheet?: boolean
    alignment?: 'center' | 'top'
    /** Renders main content in a shadow card with this node below (WALL-5146). */
    bottomAttachment?: ReactNode
    /** Card background when using bottomAttachment; ignored otherwise. */
    backgroundColor?: string
  }>

/**
 * AdaptiveWebModal is a responsive modal component that adapts to different screen sizes.
 * On larger screens, it renders as a dialog modal.
 * On smaller screens (mobile devices), it adapts into a bottom sheet.
 * Optional bottomAttachment renders content in a shadow card with a node below (WALL-5146).
 */
export function AdaptiveWebModal({
  isOpen,
  onClose,
  children,
  adaptToSheet = true,
  style,
  alignment = 'center',
  bottomAttachment,
  backgroundColor = '$surface1',
  gap,
  px,
  py,
  p,
  zIndex,
  ...rest
}: ModalProps): JSX.Element {
  const filteredRest = Object.fromEntries(Object.entries(rest).filter(([_, v]) => v !== undefined)) // Filter out undefined properties from rest
  const scrollbarStyles = useScrollbarStyles()
  const shadowProps = useShadowPropsShort()
  const isTopAligned = alignment === 'top'
  // WEB-7196 (https://linear.app/uniswap/issue/WEB-7196): Dialog.Portal must receive an explicit zIndex (never undefined) for correct stacking with Adapt/sheets.
  const portalZIndex = zIndex ?? zIndexes.modal

  const topAlignedStyles: FlexProps = isTopAligned
    ? {
        position: 'absolute',
        justifyContent: 'flex-start',
        top: '$spacing16',
      }
    : {}

  const handleClose = useCallback(
    (open: boolean) => {
      if (!open && onClose) {
        onClose()
      }
    },
    [onClose],
  )

  const sheetProps = {
    isOpen,
    gap: gap ?? '$spacing4',
    px: px ?? p ?? '$spacing24',
    py: py ?? p ?? '$spacing16',
    style,
    onClose,
    ...filteredRest,
  }

  return (
    <Dialog modal open={isOpen} onOpenChange={handleClose}>
      <VisuallyHidden>
        <Dialog.Title />
      </VisuallyHidden>
      {adaptToSheet &&
        !isTopAligned && ( // Tamagui Sheets always animate in from the bottom, so we cannot use Sheets on top aligned modals
          <Adapt when="sm">
            <WebBottomSheet {...sheetProps}>
              <Adapt.Contents />
            </WebBottomSheet>
          </Adapt>
        )}

      <Dialog.Portal zIndex={portalZIndex}>
        <Overlay key="overlay" zIndex={zIndexes.modalBackdrop} />
        {bottomAttachment != null ? (
          <Dialog.Content
            key="content"
            unstyled
            animateOnly={['transform', 'opacity']}
            animation={isOpen ? 'fastHeavy' : 'fastExitHeavy'}
            backgroundColor="$transparent"
            enterStyle={{ x: 0, y: isTopAligned ? -20 : 20, opacity: 0 }}
            exitStyle={{ x: 0, y: isTopAligned ? -20 : 10, opacity: 0 }}
            maxHeight="calc(100vh - 32px)"
            maxWidth={420}
            overflow="hidden"
            p="$none"
            style={style}
            width="calc(100vw - 32px)"
            zIndex={zIndexes.modal}
          >
            <Flex height="100%" width="100%" gap="$spacing8">
              <Flex
                {...shadowProps}
                backgroundColor={backgroundColor}
                borderColor="$surface3"
                borderRadius="$rounded16"
                borderWidth="$spacing1"
                px={px ?? p ?? '$spacing24'}
                py={py ?? p ?? '$spacing16'}
                gap={gap ?? '$gap4'}
                overflow="hidden"
                {...filteredRest}
              >
                {children}
              </Flex>
              <Flex>{bottomAttachment}</Flex>
            </Flex>
          </Dialog.Content>
        ) : (
          <Flex
            grow
            maxHeight={filteredRest.maxHeight ?? 'calc(100vh - 32px)'}
            borderRadius="$rounded16"
            justifyContent="center"
            overflow="hidden"
            {...topAlignedStyles}
          >
            <Dialog.Content
              key="content"
              bordered
              elevate
              animateOnly={['transform', 'opacity']}
              animation={isOpen ? 'fast' : 'fastExit'}
              borderColor="$surface3"
              borderRadius="$rounded16"
              enterStyle={{ x: 0, y: isTopAligned ? -12 : 12, opacity: 0 }}
              exitStyle={{ x: 0, y: isTopAligned ? -12 : 10, opacity: 0 }}
              gap={gap ?? '$spacing4'}
              m="$spacing16"
              maxHeight="calc(100vh - 32px)"
              maxWidth={420}
              $platform-web={{ overflow: 'auto' }}
              px={px ?? p ?? '$spacing24'}
              py={py ?? p ?? '$spacing16'}
              style={Object.assign({}, scrollbarStyles, style)}
              width="calc(100vw - 32px)"
              zIndex={zIndexes.modal}
              {...filteredRest}
            >
              {children}
            </Dialog.Content>
          </Flex>
        )}
      </Dialog.Portal>
    </Dialog>
  )
}

