import { Currency } from '@uniswap/sdk-core'
import { TFunction } from 'i18next'
import { CheckCircleFilled } from 'ui/src/components/icons/CheckCircleFilled'
import { CoinConvert } from 'ui/src/components/icons/CoinConvert'
import { CopyAlt } from 'ui/src/components/icons/CopyAlt'
import { Eye } from 'ui/src/components/icons/Eye'
import { EyeOff } from 'ui/src/components/icons/EyeOff'
import { Heart } from 'ui/src/components/icons/Heart'
import { InfoCircleFilled } from 'ui/src/components/icons/InfoCircleFilled'
import { ReceiveAlt } from 'ui/src/components/icons/ReceiveAlt'
import { SendAction } from 'ui/src/components/icons/SendAction'
import { ShareArrow } from 'ui/src/components/icons/ShareArrow'
import { MenuOptionItem } from 'uniswap/src/components/menus/ContextMenuV2'
import type { AccountMeta } from 'uniswap/src/features/accounts/types'
import { PortfolioBalance } from 'uniswap/src/features/dataApi/types'

const COPY_CLOSE_DELAY = 400

export enum TokenContextMenuAction {
  CopyAddress = 'copyAddress',
  Favorite = 'favorite', // wallet-only
  Swap = 'swap',
  Send = 'send',
  Receive = 'receive',
  Share = 'share',
  ViewDetails = 'viewDetails',
  HideToken = 'hideToken',
}

export type TokenContextMenuBuildInput = {
  actions: TokenContextMenuAction[]
  t: TFunction
  isWeb: boolean
  copiedAddress: boolean
  copiedUrl: boolean
  currency: Currency
  account: AccountMeta | undefined
  portfolioBalance?: PortfolioBalance
  walletAddress: string
  isFavoriteToken: boolean
  onCopyAddress: () => void | Promise<void>
  onToggleFavorite: () => void
  onNavigateToSwap: () => void
  onNavigateToSend: () => void
  onNavigateToReceive: () => void
  onShare: () => void | Promise<void>
  onNavigateToTokenDetails: () => void
  onTogglePortfolioTokenVisibility: () => void
}

function appendCopyAddress(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.CopyAddress)) {
    return
  }
  if (p.isWeb) {
    options.push({
      onPress: p.onCopyAddress,
      disabled: p.currency.isNative,
      label: p.copiedAddress ? p.t('notification.copied.address') : p.t('common.copy.address'),
      Icon: p.copiedAddress ? CheckCircleFilled : CopyAlt,
      closeDelay: COPY_CLOSE_DELAY,
      iconColor: p.copiedAddress ? '$statusSuccess' : '$neutral2',
    })
    return
  }
  options.push({
    onPress: p.onCopyAddress,
    disabled: p.currency.isNative,
    label: p.t('common.copy.address'),
    Icon: CopyAlt,
    iconColor: '$neutral2',
  })
}

function appendFavorite(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.Favorite)) {
    return
  }
  options.push({
    onPress: p.onToggleFavorite,
    label: p.isFavoriteToken
      ? p.t('explore.wallets.favorite.action.remove.short')
      : p.t('explore.tokens.favorite.action.add'),
    Icon: Heart,
    closeDelay: COPY_CLOSE_DELAY,
    iconColor: p.isFavoriteToken ? '$accent1' : '$neutral2',
  })
}

function appendSwap(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.Swap)) {
    return
  }
  options.push({
    onPress: p.onNavigateToSwap,
    label: p.t('common.button.swap'),
    Icon: CoinConvert,
    iconColor: '$neutral2',
  })
}

function appendSend(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.Send)) {
    return
  }
  options.push({
    onPress: p.onNavigateToSend,
    label: p.t('common.button.send'),
    Icon: SendAction,
    iconColor: '$neutral2',
  })
}

function appendReceive(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.account || !p.actions.includes(TokenContextMenuAction.Receive)) {
    return
  }
  options.push({
    onPress: p.onNavigateToReceive,
    label: p.t('common.button.receive'),
    Icon: ReceiveAlt,
    iconColor: '$neutral2',
  })
}

function appendShare(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.Share)) {
    return
  }
  options.push({
    onPress: p.onShare,
    label: p.copiedUrl ? p.t('notification.copied.linkUrl') : p.t('common.button.share'),
    Icon: p.copiedUrl ? CheckCircleFilled : ShareArrow,
    closeDelay: COPY_CLOSE_DELAY,
    iconColor: p.copiedUrl ? '$statusSuccess' : '$neutral2',
  })
}

function appendViewDetails(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (!p.actions.includes(TokenContextMenuAction.ViewDetails)) {
    return
  }
  options.push({
    onPress: p.onNavigateToTokenDetails,
    label: p.t('token.details'),
    Icon: InfoCircleFilled,
    iconColor: '$neutral2',
  })
}

function appendHideToken(options: MenuOptionItem[], p: TokenContextMenuBuildInput): void {
  if (
    !p.actions.includes(TokenContextMenuAction.HideToken) ||
    !p.walletAddress ||
    !p.portfolioBalance
  ) {
    return
  }
  const pb = p.portfolioBalance
  const hasMeaningful = pb.quantity > 0 && pb.balanceUSD != null && pb.balanceUSD > 0
  if (!hasMeaningful) {
    return
  }
  const isVisible = !(pb.isHidden ?? false)
  options.push({
    onPress: p.onTogglePortfolioTokenVisibility,
    label: isVisible ? p.t('tokens.action.hide') : p.t('tokens.action.unhide'),
    Icon: isVisible ? EyeOff : Eye,
    showDivider: true,
    iconColor: '$neutral2',
  })
}

export function buildTokenContextMenuDropdownOptions(
  p: TokenContextMenuBuildInput,
): MenuOptionItem[] {
  const options: MenuOptionItem[] = []
  appendCopyAddress(options, p)
  appendFavorite(options, p)
  appendSwap(options, p)
  appendSend(options, p)
  appendReceive(options, p)
  appendShare(options, p)
  appendViewDetails(options, p)
  appendHideToken(options, p)
  return options
}
