import { Currency } from '@uniswap/sdk-core'
import { useCurrencyInfo } from 'hooks/Tokens'
import { useTheme } from 'lib/styled-components'
import { useMemo } from 'react'
import { useExtractedTokenColor } from 'ui/src'
import {
  assetsCoingeckoHttpsToWebMirrorPath,
  coinImagesCoingeckoHttpsToWebMirrorPath,
} from 'utilities/src/format/webMirrorPath'

type ContrastSettings = { backgroundColor: string; darkMode: boolean }

/** Maps CoinGecko logo URLs to `/web` mirror paths for color extraction; other URLs pass through. */
export function coingeckoLogoUrlForColorExtraction(src?: string): string | undefined {
  if (!src) {
    return undefined
  }
  return (
    coinImagesCoingeckoHttpsToWebMirrorPath(src) ??
    assetsCoingeckoHttpsToWebMirrorPath(src) ??
    src
  )
}

export function useColor(currency?: Currency, contrastSettings?: ContrastSettings) {
  const theme = useTheme()
  const currencyInfo = useCurrencyInfo(currency)
  const src = currencyInfo?.logoUrl ?? undefined

  return (
    useSrcColor(src, currency?.name, contrastSettings?.backgroundColor).tokenColor ?? theme.accent1
  )
}

export function useSrcColor(src?: string, currencyName?: string, backgroundColor?: string) {
  const theme = useTheme()

  const extractSrc = useMemo(() => coingeckoLogoUrlForColorExtraction(src), [src])

  return useExtractedTokenColor(
    extractSrc,
    currencyName,
    backgroundColor ?? theme.surface1,
    theme.accent1,
  )
}
