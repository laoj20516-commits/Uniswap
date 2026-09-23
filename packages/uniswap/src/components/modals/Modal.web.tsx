import type { ComponentProps } from 'react'
import { useCallback, useState } from 'react'
import { AdaptiveWebModal, WebBottomSheet } from 'ui'
import { INTERFACE_NAV_HEIGHT } from 'ui/src/theme'
import { TextInput } from 'uniswap/src/components/input/TextInput'
import { ModalProps } from 'uniswap/src/components/modals/ModalProps'
import Trace from 'uniswap/src/features/telemetry/Trace'
import { isExtension, isInterface } from 'utilities/src/platform'

export function Modal({
  children,
  name,
  onClose,
  fullScreen,
  backgroundColor,
  isModalOpen = true,
  alignment = 'center',
  maxWidth,
  maxHeight,
  height,
  padding,
  bottomAttachment,
  gap,
  paddingX,
  paddingY,
  analyticsProperties,
  skipLogImpression,
  position,
  flex,
  zIndex,
  isDismissible = true,
  testID,
}: ModalProps): JSX.Element {
  // Align with Modal.native: when closed, do not keep children mounted under a hidden sheet.
  // Send mounts Review + speed-bump Modals with isModalOpen=false at once; starting
  // fullyClosed=false left children in the tree and confused open/close assumptions.
  const [fullyClosed, setFullyClosed] = useState(() => !isModalOpen)

  if (fullyClosed && isModalOpen) {
    setFullyClosed(false)
  }

  const handleExitAnimationComplete = useCallback(() => {
    setFullyClosed(true)
  }, [])

  return (
    <Trace
      logImpression={skipLogImpression ? false : isModalOpen}
      modal={name}
      properties={analyticsProperties}
    >
      {(isModalOpen || !fullyClosed) && (
        <AdaptiveWebModal
          testID={testID}
          position={position}
          bottomAttachment={bottomAttachment}
          shadowOpacity={isExtension ? 0 : undefined}
          borderWidth={isExtension ? 0 : undefined}
          adaptToSheet={isInterface}
          alignment={alignment}
          backgroundColor={backgroundColor}
          height={height ?? (fullScreen ? '100%' : undefined)}
          isOpen={isModalOpen}
          m="$none"
          maxWidth={maxWidth}
          maxHeight={maxHeight}
          gap={gap}
          zIndex={zIndex}
          $sm={{
            p: padding ?? '$spacing12',
            ...(isInterface && {
              '$platform-web': {
                height: height ?? 'max-content',
                maxHeight: `calc(100dvh - ${INTERFACE_NAV_HEIGHT}px)`,
              },
            }),
          }}
          p={padding ?? '$spacing24'}
          px={paddingX}
          py={paddingY}
          flex={flex}
          onClose={isDismissible ? onClose : undefined}
          onExitAnimationComplete={handleExitAnimationComplete}
        >
          {/*
            To keep this consistent with how the `Modal` works on native mobile, we only mount the children when the modal is open.
            It is critical for the modal to work this way or else it breaks existing assumptions throughout our codebase about when components are mounted / unmounted.
          */}
          {fullyClosed ? null : children}
        </AdaptiveWebModal>
      )}
    </Trace>
  )
}

/**
 * Web: dedicated bottom sheet (gorhom detached parity — horizontal inset, optional hidden handle).
 * Avoids AdaptiveWebDialog on narrow viewports when `adaptToSheet` is false (e.g. extension).
 */
export function BottomSheetDetachedModal({
  children,
  name,
  onClose,
  isModalOpen = true,
  isDismissible = true,
  hideHandlebar,
  backgroundColor,
  analyticsProperties,
  skipLogImpression,
  gap,
  padding,
  paddingX,
  paddingY,
  maxHeight,
  maxWidth,
  height,
}: ModalProps): JSX.Element {
  const [fullyClosed, setFullyClosed] = useState(false)

  if (fullyClosed && isModalOpen) {
    setFullyClosed(false)
  }

  const handleExitAnimationComplete = useCallback(() => {
    setFullyClosed(true)
  }, [])

  return (
    <Trace
      logImpression={skipLogImpression ? false : isModalOpen}
      modal={name}
      properties={analyticsProperties}
    >
      {(isModalOpen || !fullyClosed) && (
        <WebBottomSheet
          detachedHorizontalMargins
          backgroundColor={backgroundColor}
          gap={gap ?? '$spacing12'}
          hideHandlebar={hideHandlebar}
          isDismissible={isDismissible}
          isOpen={isModalOpen}
          maxHeight={maxHeight}
          maxWidth={maxWidth}
          height={height ?? undefined}
          p={padding ?? '$spacing8'}
          px={paddingX}
          py={paddingY}
          $sm={{
            ...(isInterface && {
              '$platform-web': {
                height: height ?? 'max-content',
                maxHeight: `calc(100dvh - ${INTERFACE_NAV_HEIGHT}px)`,
              },
            }),
          }}
          onClose={isDismissible ? onClose : undefined}
          onExitAnimationComplete={handleExitAnimationComplete}
        >
          {fullyClosed ? null : children}
        </WebBottomSheet>
      )}
    </Trace>
  )
}

export function BottomSheetTextInput(props: ComponentProps<typeof TextInput>): JSX.Element {
  return <TextInput {...props} />
}
