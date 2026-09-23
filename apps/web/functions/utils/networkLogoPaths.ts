import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/**
 * Chain marks served from the web app origin at `/images/logos/*` (static assets in production build).
 * Token bitmaps use `/web/token-logos/` — see `utilities/src/tokens/tokenLogoUrl.ts`.
 */
export const NETWORK_LOGO_PUBLIC_ROOT = '/images/logos' as const

/** Official filenames under `public/images/logos/` (OG / SSR). */
export const NETWORK_LOGO_FILENAME_BY_CHAIN: Readonly<Partial<Record<Chain, string>>> = {
  [Chain.Polygon]: 'Polygon_Logo.png',
  [Chain.Arbitrum]: 'Arbitrum_Logo.png',
  [Chain.Optimism]: 'Optimism_Logo.png',
  [Chain.Celo]: 'Celo_Logo.png',
  [Chain.Base]: 'Base_Logo.png',
  [Chain.Bnb]: 'BNB_Logo.png',
  [Chain.Avalanche]: 'Avax_Logo.png',
  [Chain.Blast]: 'Blast_Logo.png',
  [Chain.Zora]: 'Zora_Logo.png',
  [Chain.Zksync]: 'zkSync_Logo.png',
} as const

export function buildNetworkLogoUrl(origin: string, chain: string): string {
  const filename = NETWORK_LOGO_FILENAME_BY_CHAIN[chain as Chain]
  if (!filename) {
    return ''
  }
  const normalizedOrigin = origin.endsWith('/') ? origin.slice(0, -1) : origin
  return `${normalizedOrigin}${NETWORK_LOGO_PUBLIC_ROOT}/${filename}`
}
