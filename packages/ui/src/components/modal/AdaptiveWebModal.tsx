import { type ComponentProps, type FunctionComponent, forwardRef, useCallback } from 'react'
import { Adapt, Dialog, styled, useMedia, VisuallyHidden, type TamaguiElement } from 'tamagui'
import { CloseIconProps, CloseIconWithHover } from 'ui/src/components/icons/CloseIconWithHover'
import type { AdaptiveWebModalProps } from 'ui/src/components/modal/AdaptiveWebModal.types'
import { AdaptiveWebModalDialogBranch } from 'ui/src/components/modal/AdaptiveWebModalDialogBranch'
import { WebBottomSheet } from 'ui/src/components/modal/AdaptiveWebModalWebBottomSheet'
import { useWebDialogExitComplete } from 'ui/src/components/modal/useWebDialogExitComplete'
import { useScrollbarStyles } from 'ui/src/styles/ScrollbarStyles'
import { zIndexes } from 'ui/src/theme'
import { useShadowPropsShort } from 'ui/src/theme/shadows'
import { coalesceTestIdProps, splitHostTestId } from 'ui/src/utils/coalesceTestIdProps'
import { useMergeRefWithDomDataTestId } from 'ui/src/utils/useMergeRefWithDomDataTestId'
import { isInterface } from 'utilities/src/platform'

export type { AdaptiveWebModalProps } from 'ui/src/components/modal/AdaptiveWebModal.types'
export { ADAPTIVE_MODAL_ANIMATION_DURATION } from 'ui/src/components/modal/adaptiveWebModalConstants'
export { WebBottomSheet } from 'ui/src/components/modal/AdaptiveWebModalWebBottomSheet'

export function ModalCloseIcon(props: CloseIconProps): JSX.Element {
  // hide close icon on bottom sheet on interface
  const sm = useMedia().sm
  const hideCloseIcon = isInterface && sm
  return hideCloseIcon ? <></> : <CloseIconWithHover {...props} />
}

const OverlayFrame = styled(Dialog.Overlay, {
  animation: '300ms',
  backgroundColor: '$scrim',
  opacity: 0.5,
  enterStyle: { opacity: 0 },
  exitStyle: { opacity: 0 },
  // Chrome 144+ / modern engines: reduce scroll chaining from modal backdrop (CSS-Tricks Dec 2025 update).
  '$platform-web': {
    overscrollBehavior: 'contain',
  },
})

const Overlay = forwardRef<TamaguiElement, ComponentProps<typeof OverlayFrame>>(
  function Overlay(props, ref) {
    // Animated OverlayFrame cannot map `testID` to DOM `data-testid`. Consume it as `hostTestId`
    // and write the attribute on the host via the merged ref (same contract as HostTestableButtonShell).
    const { hostTestId, frameProps } = splitHostTestId(props)
    const mergedRef = useMergeRefWithDomDataTestId(ref, hostTestId)
    return <OverlayFrame ref={mergedRef} {...frameProps} />
  },
)

/**
 * AdaptiveWebModal is a responsive modal component that adapts to different screen sizes.
 * On larger screens, it renders as a dialog modal.
 * On smaller screens (mobile devices), it adapts into a bottom sheet.
 * Optional bottomAttachment renders content in a shadow card with a node below (WALL-5146).
 *
 * Scroll lock follows upstream Uniswap/interface: Dialog `disableRemoveScroll` + outer
 * `ui` RemoveScroll (CSS overflow on sheets) so react-remove-scroll does not aria-hide
 * focused page content (Chrome "Blocked aria-hidden..." on landing CTAs).
 */
function AdaptiveWebModalInner(props: AdaptiveWebModalProps): JSX.Element {
  const {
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
    disableRemoveScroll = false,
    onExitAnimationComplete,
    ...rest
  } = props
  const filteredRest = Object.fromEntries(
    Object.entries(coalesceTestIdProps(rest)).filter(([_, v]) => v !== undefined),
  ) // Filter out undefined properties from rest
  const scrollbarStyles = useScrollbarStyles()
  const shadowProps = useShadowPropsShort()
  const isTopAligned = alignment === 'top'
  const sm = useMedia().sm
  const sheetMode = Boolean(adaptToSheet && !isTopAligned && sm)
  const { onOverlayTransitionEnd, onContentTransitionEnd } = useWebDialogExitComplete({
    isOpen,
    enabled: !sheetMode,
    onExitAnimationComplete,
  })
  // WEB-7196 (https://linear.app/uniswap/issue/WEB-7196): Dialog.Portal must receive an explicit zIndex (never undefined) for correct stacking with Adapt/sheets.
  const portalZIndex = zIndex ?? zIndexes.modal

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
    disableRemoveScroll,
    onExitAnimationComplete: sheetMode ? onExitAnimationComplete : undefined,
    ...filteredRest,
  }

  return (
    <Dialog
      modal
      open={isOpen}
      disableRemoveScroll={disableRemoveScroll}
      onOpenChange={handleClose}
    >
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
        {/* EXT-745: sync child unmount to real exit motion via transitionend on web. */}
        <Overlay
          key="overlay"
          testID="adaptive-web-modal-overlay"
          zIndex={zIndexes.modalBackdrop}
          // @ts-expect-error — transitionend is web-only; Tamagui overlay forwards native event props on web.
          onTransitionEnd={onOverlayTransitionEnd}
        />
        <AdaptiveWebModalDialogBranch
          backgroundColor={backgroundColor}
          bottomAttachment={bottomAttachment}
          filteredRest={filteredRest}
          gap={gap}
          isOpen={isOpen}
          isTopAligned={isTopAligned}
          p={p}
          px={px}
          py={py}
          scrollbarStyles={scrollbarStyles}
          shadowProps={shadowProps}
          style={style}
          onContentTransitionEnd={onContentTransitionEnd}
        >
          {children}
        </AdaptiveWebModalDialogBranch>
      </Dialog.Portal>
    </Dialog>
  )
}

export const AdaptiveWebModal: FunctionComponent<AdaptiveWebModalProps> = AdaptiveWebModalInner
