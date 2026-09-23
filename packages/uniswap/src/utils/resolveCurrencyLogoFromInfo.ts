import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { buildPreferredTokenLogoSources } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { rawGithubHttpsToWebMirrorPath } from 'utilities/src/format/webMirrorPath'
import { isInterface } from 'utilities/src/platform'

/** Web CRA proxy serves GitHub raw under `/web/raw.githubusercontent.com/…` (see apps/web setupProxy). */
function toWebPrimaryLogoUri(uri: string | undefined): string | undefined {
  if (!uri || !isInterface) {
    return uri
  }
  if (!uri.startsWith('https://raw.githubusercontent.com/')) {
    return uri
  }
  return rawGithubHttpsToWebMirrorPath(uri) ?? uri
}

/**
 * Pure resolution for {@link CurrencyLogo}: same `buildPreferredTokenLogoSources` graph as production
 * so tests can lock URL choice without rendering React.
 *
 * Web clients serve Uniswap assets via `/web/raw.githubusercontent.com/…` mirror; use that as the
 * primary `<img src>` on web (see token selector / default-token integration tests).
 *
 * `symbol` / `name` follow {@link import('@uniswap/sdk-core').ICurrency}: both are optional on `Currency`.
 */
export function resolveCurrencyLogoFromInfo(currencyInfo: CurrencyInfo): {
  uri: string | undefined
  fallbackSrcs: string[] | undefined
  chainId: number
  symbol: string | undefined
  name: string | null | undefined
} {
  const { currency, logoUrl } = currencyInfo
  const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(currency, logoUrl)
  const primaryUri = toWebPrimaryLogoUri(uri)
  return {
    uri: primaryUri,
    fallbackSrcs: fallbackSrcs.length ? fallbackSrcs : undefined,
    chainId: currency.chainId,
    symbol: currency.symbol,
    name: currency.name,
  }
}
