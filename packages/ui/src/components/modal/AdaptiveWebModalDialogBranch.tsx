import type {
  ComponentProps,
  ComponentType,
  PropsWithChildren,
  ReactNode,
  TransitionEvent,
} from 'react'
import { Dialog } from 'tamagui'
import { Flex, FlexProps } from 'ui/src/components/layout'
import type { AdaptiveWebModalProps } from 'ui/src/components/modal/AdaptiveWebModal.types'
import { zIndexes } from 'ui/src/theme'

type DialogContentProps = ComponentProps<typeof Dialog.Content> & {
  onTransitionEnd?: (event: TransitionEvent) => void
}

const DialogContent = Dialog.Content as ComponentType<DialogContentProps>

export type AdaptiveWebModalDialogBranchProps = {
  bottomAttachment: ReactNode | null | undefined
  children: PropsWithChildren<unknown>['children']
  filteredRest: Record<string, unknown>
  scrollbarStyles: ReturnType<typeof import('ui/src/styles/ScrollbarStyles')['useScrollbarStyles']>
  shadowProps: ReturnType<typeof import('ui/src/theme/shadows')['useShadowPropsShort']>
  backgroundColor: NonNullable<AdaptiveWebModalProps['backgroundColor']>
  gap: FlexProps['gap']
  px: FlexProps['px']
  py: FlexProps['py']
  p: FlexProps['p']
  style: AdaptiveWebModalProps['style']
  isOpen: boolean
  isTopAligned: boolean
  onContentTransitionEnd: (e: TransitionEvent) => void
}

type DialogBranchLayoutProps = Omit<AdaptiveWebModalDialogBranchProps, 'bottomAttachment'>

function dialogDataState(isOpen: boolean): 'open' | 'closed' {
  return isOpen ? 'open' : 'closed'
}

function AdaptiveWebModalDialogWithBottomAttachment({
  bottomAttachment,
  children,
  filteredRest,
  shadowProps,
  backgroundColor,
  gap,
  px,
  py,
  p,
  style,
  isOpen,
  isTopAligned,
  onContentTransitionEnd,
}: DialogBranchLayoutProps & { bottomAttachment: ReactNode }): JSX.Element {
  return (
    <DialogContent
      key="content"
      unstyled
      animateOnly={['transform', 'opacity']}
      animation={isOpen ? 'fastHeavy' : 'fastExitHeavy'}
      backgroundColor="$transparent"
      data-state={dialogDataState(isOpen)}
      enterStyle={{ x: 0, y: isTopAligned ? -20 : 20, opacity: 0 }}
      exitStyle={{ x: 0, y: isTopAligned ? -20 : 10, opacity: 0 }}
      maxHeight="calc(100vh - 32px)"
      maxWidth={420}
      overflow="hidden"
      p="$none"
      style={style}
      width="calc(100vw - 32px)"
      zIndex={zIndexes.modal}
      $platform-web={{ overscrollBehavior: 'contain' }}
      onTransitionEnd={onContentTransitionEnd}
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
    </DialogContent>
  )
}

function AdaptiveWebModalDialogDefault({
  children,
  filteredRest,
  scrollbarStyles,
  gap,
  px,
  py,
  p,
  style,
  isOpen,
  isTopAligned,
  onContentTransitionEnd,
}: DialogBranchLayoutProps): JSX.Element {
  const topAlignedStyles: FlexProps = isTopAligned
    ? {
        position: 'absolute',
        justifyContent: 'flex-start',
        top: '$spacing16',
      }
    : {}

  return (
    <Flex
      grow
      borderRadius="$rounded16"
      justifyContent="center"
      maxHeight={(filteredRest.maxHeight as FlexProps['maxHeight']) ?? 'calc(100vh - 32px)'}
      overflow="hidden"
      {...topAlignedStyles}
    >
      <DialogContent
        key="content"
        bordered
        elevate
        animateOnly={['transform', 'opacity']}
        animation={isOpen ? 'fast' : 'fastExit'}
        borderColor="$surface3"
        borderRadius="$rounded16"
        data-state={dialogDataState(isOpen)}
        enterStyle={{ x: 0, y: isTopAligned ? -12 : 12, opacity: 0 }}
        exitStyle={{ x: 0, y: isTopAligned ? -12 : 10, opacity: 0 }}
        gap={gap ?? '$spacing4'}
        m="$spacing16"
        maxHeight="calc(100vh - 32px)"
        maxWidth={420}
        $platform-web={{ overflow: 'auto', overscrollBehavior: 'contain' }}
        px={px ?? p ?? '$spacing24'}
        py={py ?? p ?? '$spacing16'}
        style={Object.assign({}, scrollbarStyles, style)}
        width="calc(100vw - 32px)"
        zIndex={zIndexes.modal}
        onTransitionEnd={onContentTransitionEnd}
        {...filteredRest}
      >
        {children}
      </DialogContent>
    </Flex>
  )
}

export function AdaptiveWebModalDialogBranch(
  props: AdaptiveWebModalDialogBranchProps,
): JSX.Element {
  const { bottomAttachment, ...layoutProps } = props

  if (bottomAttachment != null) {
    return (
      <AdaptiveWebModalDialogWithBottomAttachment
        {...layoutProps}
        bottomAttachment={bottomAttachment}
      />
    )
  }

  return <AdaptiveWebModalDialogDefault {...layoutProps} />
}
