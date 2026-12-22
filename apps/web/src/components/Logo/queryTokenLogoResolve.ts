import { Token } from '@uniswap/sdk-core'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import type { GqlSearchToken } from 'graphql/data/SearchTokens'
import type { TokenStat } from 'state/explore/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildPreferredTokenLogoSources,
  buildPreferredTokenLogoSourcesFromUrl,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { normalizeTokenLogoUrl } from 'utilities/src/tokens/tokenLogoUrl'
import { isAddress } from 'utilities/src/addresses'
import { extractQueryTokenRawLogoUrl } from 'components/Logo/queryTokenLogoResolve.utils'

/**
 * Logo URL pipeline for {@link QueryTokenLogo}: same module graph as production
 * (`normalizeTokenLogoUrl` from `utilities/src/tokens/tokenLogoUrl` + `buildPreferredTokenLogoSources*`) so unit tests can
 * lock behavior without React or snapshot-only coverage.
 *
 * @see {@link import('uniswap/src/utils/getInitialLogoUrl').getInitialLogoUrl} — `address` + `chainId` + optional backup (TDP preload, same `normalize` + Uniswap assets GitHub rules).
 */
type QueryTokenLogoResolved =
  | {
      kind: 'token-stat-erc20'
      chainId: UniverseChainId
      uri?: string
      fallbackSrcs?: string[]
      name: string
      symbol: string
    }
  | {
      kind: 'token-stat-url-only'
      chainId: UniverseChainId
      uri?: string
      fallbackSrcs?: string[]
      name?: string
      symbol?: string
    }
  | {
      kind: 'portfolio'
      chainId: UniverseChainId
      /** `PortfolioLogo` `images={[imageUrl]}` — may be undefined when raw logo missing / empty after trim. */
      imageUrl?: string
    }

export function resolveQueryTokenLogo(input: {
  chainId: UniverseChainId
  token?: GqlSearchToken | TokenStat
}): QueryTokenLogoResolved {
  const { chainId, token } = input
  const isNative = token?.address === NATIVE_CHAIN_ID
  const isTokenStat = Boolean(token && 'volume' in token)

  const rawLogo = extractQueryTokenRawLogoUrl(token)
  const logoUrl = normalizeTokenLogoUrl(rawLogo ?? undefined)

  const tokenStatErc20Address =
    isTokenStat && !isNative && token ? isAddress(token.address) : false

  if (tokenStatErc20Address && token && 'volume' in token) {
    const stat = token
    const tokenCurrency = new Token(
      chainId,
      tokenStatErc20Address,
      stat.decimals ?? 18,
      stat.symbol ?? 'UNKNOWN',
      stat.name ?? 'Token',
    )
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSources(tokenCurrency, logoUrl)
    return {
      kind: 'token-stat-erc20',
      chainId,
      uri,
      fallbackSrcs: fallbackSrcs.length ? fallbackSrcs : undefined,
      name: tokenCurrency.name ?? 'Token',
      symbol: tokenCurrency.symbol ?? 'UNKNOWN',
    }
  }

  if (isTokenStat && !isNative && token && logoUrl) {
    const stat = token as TokenStat
    const { uri, fallbackSrcs } = buildPreferredTokenLogoSourcesFromUrl(logoUrl, { chainId })
    return {
      kind: 'token-stat-url-only',
      chainId,
      uri,
      fallbackSrcs: fallbackSrcs.length ? fallbackSrcs : undefined,
      name: stat.name ?? undefined,
      symbol: stat.symbol ?? undefined,
    }
  }

  return {
    kind: 'portfolio',
    chainId,
    imageUrl: logoUrl,
  }
}
