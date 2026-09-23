import { iconSizes } from 'ui/src/theme'
import * as Platform from 'utilities/src/platform'

/**
 * Official placement: desktop web shows quick-select in the buy header row;
 * mobile web / native show it inline in the amount row (see CurrencyInputPanel).
 */
export type QuickSelectLayoutVariant = 'desktop-header' | 'mobile-inline'

/** app.uniswap.org mainnet rail: ETH, USDC, USDT, WBTC, WETH (both breakpoints). */
export const MAX_NUMBER_OF_TOKENS_DESKTOP = 5
export const MAX_NUMBER_OF_TOKENS_MOBILE = 5

export type QuickSelectDisplayConfig = {
  variant: QuickSelectLayoutVariant
  maxTokens: number
  logoSize: number
  gap: '$gap4' | '$gap8'
  showHoverReveal: boolean
  extraMarginForHoverAnimation: number
}

const WEB_HOVER_SCALE = 1.1

export function getMaxQuickSelectTokens(): number {
  return Platform.isInterfaceDesktop ? MAX_NUMBER_OF_TOKENS_DESKTOP : MAX_NUMBER_OF_TOKENS_MOBILE
}

export function getQuickSelectLayoutVariant(): QuickSelectLayoutVariant {
  return Platform.isInterfaceDesktop ? 'desktop-header' : 'mobile-inline'
}

export function getQuickSelectDisplayConfig(): QuickSelectDisplayConfig {
  const desktop = Platform.isInterfaceDesktop
  const logoSize = desktop ? iconSizes.icon20 : iconSizes.icon24

  return {
    variant: getQuickSelectLayoutVariant(),
    maxTokens: getMaxQuickSelectTokens(),
    logoSize,
    gap: desktop ? '$gap4' : '$gap8',
    showHoverReveal: Platform.isHoverable,
    extraMarginForHoverAnimation: Platform.isHoverable
      ? Math.ceil(logoSize * (WEB_HOVER_SCALE - 1))
      : 0,
  }
}
