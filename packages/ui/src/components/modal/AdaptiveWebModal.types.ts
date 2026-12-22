import type { PropsWithChildren, ReactNode } from 'react'
import type { GetProps, View } from 'tamagui'

export type AdaptiveWebModalProps = GetProps<typeof View> &
  PropsWithChildren<{
    isOpen: boolean
    onClose?: () => void
    adaptToSheet?: boolean
    alignment?: 'center' | 'top'
    /** Renders main content in a shadow card with this node below (WALL-5146). */
    bottomAttachment?: ReactNode
    /** Card background when using bottomAttachment; ignored otherwise. */
    backgroundColor?: GetProps<typeof View>['backgroundColor']
    /** Fires once per close, after exit motion (or fallback). See EXT-745. */
    onExitAnimationComplete?: () => void
    /**
     * Skip Tamagui Dialog / Sheet built-in RemoveScroll; pair with `ui` RemoveScroll
     * (CSS overflow) so portaled sheets do not aria-hide focused page content.
     * @see Uniswap/interface AdaptiveWebModal `disableRemoveScroll`
     */
    disableRemoveScroll?: boolean
  }>

export type WebBottomSheetOwnProps = {
  detachedHorizontalMargins?: boolean
  hideHandlebar?: boolean
  isDismissible?: boolean
}

export type WebBottomSheetProps = AdaptiveWebModalProps & WebBottomSheetOwnProps
