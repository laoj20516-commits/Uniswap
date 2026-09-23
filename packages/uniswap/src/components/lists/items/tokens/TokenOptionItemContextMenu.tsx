import { Currency } from '@uniswap/sdk-core'
import React, { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDispatch } from 'react-redux'
import {
  TokenContextMenuAction,
  buildTokenContextMenuDropdownOptions,
} from 'uniswap/src/components/lists/items/tokens/tokenOptionItemContextMenuOptions'
import {
  ContextMenu,
  ContextMenuProps,
  MenuOptionItem,
} from 'uniswap/src/components/menus/ContextMenuV2'
import { ContextMenuTriggerMode } from 'uniswap/src/components/menus/types'
import { UNISWAP_WEB_URL } from 'uniswap/src/constants/urls'
import { useAccountMeta, useUniswapContext } from 'uniswap/src/contexts/UniswapContext'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { usePortfolioCacheUpdater } from 'uniswap/src/features/dataApi/balances'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import { useSelectHasTokenFavorited } from 'uniswap/src/features/favorites/useSelectHasTokenFavorited'
import { useToggleFavoriteCallback } from 'uniswap/src/features/favorites/useToggleFavoriteCallback'
import { pushNotification } from 'uniswap/src/features/notifications/slice'
import { AppNotificationType, CopyNotificationType } from 'uniswap/src/features/notifications/types'
import { ElementName, SharedEventName } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send.web'
import { setTokenVisibility } from 'uniswap/src/features/visibility/slice'
import { setClipboard } from 'uniswap/src/utils/clipboard'
import {
  currencyAddress,
  currencyId,
  currencyIdToAddress,
  currencyIdToChain,
} from 'uniswap/src/utils/currencyId'
import { getTokenDetailsURL } from 'uniswap/src/utils/linking'
import { isWeb } from 'utilities/src/platform'
import { useTrace } from 'utilities/src/telemetry/trace/TraceContext'

export { TokenContextMenuAction }

const COPY_CLOSE_DELAY = 400

interface TokenOptionItemContextMenuProps {
  children: ReactNode
  currency: Currency
  /** When set (e.g. token row from portfolio), user can hide/unhide from portfolio totals. */
  portfolioBalance?: PortfolioBalance
  isOpen: boolean
  openMenu?: ContextMenuProps['openMenu']
  closeMenu: ContextMenuProps['closeMenu']
  triggerMode?: ContextMenuTriggerMode
  actions: TokenContextMenuAction[]
}

function _TokenOptionItemContextMenu({
  children,
  currency,
  portfolioBalance,
  isOpen,
  openMenu,
  closeMenu,
  triggerMode = ContextMenuTriggerMode.Secondary,
  actions,
}: TokenOptionItemContextMenuProps): JSX.Element {
  const { t } = useTranslation()
  const account = useAccountMeta()
  const {
    navigateToTokenDetails,
    navigateToSwapFlow,
    navigateToSendFlow,
    navigateToReceive,
    handleShareToken,
  } = useUniswapContext()
  const dispatch = useDispatch()
  const { isTestnetModeEnabled } = useEnabledChains()
  const [copiedAddress, setCopiedAddress] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)
  const trace = useTrace()

  const walletAddress = account?.address ?? ''
  const hideTokenEnabled = actions.includes(TokenContextMenuAction.HideToken)
  const updatePortfolioCache = usePortfolioCacheUpdater(
    hideTokenEnabled && portfolioBalance && walletAddress ? walletAddress : '',
  )

  const id = currencyId(currency)
  const copyFeedbackTimeoutRef = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => {
    return (): void => {
      if (copyFeedbackTimeoutRef.current !== undefined) {
        clearTimeout(copyFeedbackTimeoutRef.current)
      }
    }
  }, [])

  const scheduleCopyFeedbackReset = useCallback(
    (resetCopiedState: () => void): void => {
      if (copyFeedbackTimeoutRef.current !== undefined) {
        clearTimeout(copyFeedbackTimeoutRef.current)
      }
      copyFeedbackTimeoutRef.current = setTimeout(() => {
        copyFeedbackTimeoutRef.current = undefined
        resetCopiedState()
        closeMenu()
      }, COPY_CLOSE_DELAY)
    },
    [closeMenu],
  )

  const onNavigateToTokenDetails = useCallback(() => {
    if (isTestnetModeEnabled) {
      return
    }
    closeMenu()
    navigateToTokenDetails(id)
    sendAnalyticsEvent(SharedEventName.ELEMENT_CLICKED, {
      element: ElementName.TokenItem,
      ...trace,
    })
  }, [isTestnetModeEnabled, closeMenu, navigateToTokenDetails, id, trace])

  const onCopyAddress = useCallback(async (): Promise<void> => {
    await setClipboard(currencyAddress(currency))
    if (!isWeb) {
      dispatch(
        pushNotification({
          type: AppNotificationType.Copied,
          copyType: CopyNotificationType.Address,
        }),
      )
    }
    setCopiedAddress(true)
    scheduleCopyFeedbackReset(() => setCopiedAddress(false))
  }, [dispatch, currency, scheduleCopyFeedbackReset])

  const isFavoriteToken = useSelectHasTokenFavorited(id)
  const toggleFavorite = useToggleFavoriteCallback(id, isFavoriteToken, currency.name)
  const onToggleFavorite = useCallback(() => {
    toggleFavorite()
    closeMenu()
  }, [closeMenu, toggleFavorite])

  const onNavigateToSwap = useCallback(() => {
    closeMenu()
    navigateToSwapFlow({ outputCurrencyId: id })
    sendAnalyticsEvent(SharedEventName.ELEMENT_CLICKED, {
      element: ElementName.Swap,
      ...trace,
    })
  }, [closeMenu, navigateToSwapFlow, id, trace])

  const onNavigateToSend = useCallback(() => {
    closeMenu()
    navigateToSendFlow({
      chainId: currency.chainId,
      currencyAddress: currencyAddress(currency) as `0x${string}`,
    })
  }, [closeMenu, currency, navigateToSendFlow])

  const onNavigateToReceive = useCallback(() => {
    closeMenu()
    navigateToReceive()
  }, [closeMenu, navigateToReceive])

  const onTogglePortfolioTokenVisibility = useCallback(() => {
    if (!portfolioBalance || !walletAddress) {
      return
    }
    const isVisible = !(portfolioBalance.isHidden ?? false)
    // `usePortfolioCacheUpdater` names the first arg `hidden`; callers pass current `isVisible` so the next `isHidden` matches toggle intent (same as web `useTokenContextMenu`).
    updatePortfolioCache(isVisible, portfolioBalance)
    dispatch(
      setTokenVisibility({
        currencyId: portfolioBalance.currencyInfo.currencyId.toLowerCase(),
        isVisible: !isVisible,
      }),
    )
    closeMenu()
  }, [portfolioBalance, walletAddress, updatePortfolioCache, dispatch, closeMenu])

  const onShare = useCallback(async () => {
    if (isWeb) {
      const url =
        UNISWAP_WEB_URL +
        getTokenDetailsURL({
          address: currencyIdToAddress(id),
          chain: currencyIdToChain(id) ?? undefined,
        })
      await setClipboard(url)
      setCopiedUrl(true)
      scheduleCopyFeedbackReset(() => setCopiedUrl(false))
    } else {
      handleShareToken({ currencyId: id })
      closeMenu()
    }
  }, [closeMenu, handleShareToken, id, scheduleCopyFeedbackReset])

  const dropdownOptions: MenuOptionItem[] = useMemo(() => {
    return buildTokenContextMenuDropdownOptions({
      actions,
      t,
      isWeb,
      copiedAddress,
      copiedUrl,
      currency,
      account,
      portfolioBalance,
      walletAddress,
      isFavoriteToken,
      onCopyAddress,
      onToggleFavorite,
      onNavigateToSwap,
      onNavigateToSend,
      onNavigateToReceive,
      onShare,
      onNavigateToTokenDetails,
      onTogglePortfolioTokenVisibility,
    })
  }, [
    actions,
    account,
    currency,
    portfolioBalance,
    walletAddress,
    onTogglePortfolioTokenVisibility,
    onCopyAddress,
    copiedAddress,
    t,
    onToggleFavorite,
    isFavoriteToken,
    onNavigateToSwap,
    onNavigateToSend,
    onNavigateToReceive,
    onShare,
    copiedUrl,
    onNavigateToTokenDetails,
  ])

  return (
    <ContextMenu
      menuItems={dropdownOptions}
      triggerMode={triggerMode}
      isOpen={isOpen}
      closeMenu={closeMenu}
      openMenu={openMenu}
      offsetY={4}
    >
      {children}
    </ContextMenu>
  )
}

export const TokenOptionItemContextMenu = React.memo(_TokenOptionItemContextMenu)
