/** Single source for outage close-button test ids (UI + Playwright). */
export const outageBannerCloseTestIds = {
  uniswap: {
    legacy: 'uniswap-outage-banner',
    close: 'uniswap-outage-banner-close',
  },
  monad: {
    legacy: 'monad-outage-banner',
    close: 'monad-outage-banner-close',
  },
} as const
