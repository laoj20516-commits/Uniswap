import {
  dedupeOrdered,
  isUniswapAssetsBlockchainsRawHttps,
  webRawGithubMirrorToDirectHttps,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'

/** `/web/raw...` mirror that maps to Uniswap assets HTTPS: prefer local token-icons mirror then direct GitHub. */
export function resolveWebRawMirrorToPreferredSources(params: {
  normalizedRemote: string
  localsFiltered: string[]
  ethBridged: string[]
}): { uri: string | undefined; fallbackSrcs: string[] } | null {
  const directHttps = webRawGithubMirrorToDirectHttps(params.normalizedRemote)
  if (!directHttps || !isUniswapAssetsBlockchainsRawHttps(directHttps)) {
    return null
  }
  const primaryLocal = params.localsFiltered[0]
  if (primaryLocal) {
    return {
      uri: primaryLocal,
      fallbackSrcs: dedupeOrdered([
        ...params.localsFiltered.slice(1),
        ...params.ethBridged,
        directHttps,
        params.normalizedRemote,
      ]),
    }
  }
  return {
    uri: directHttps,
    fallbackSrcs: dedupeOrdered([
      params.normalizedRemote,
      ...params.localsFiltered,
      ...params.ethBridged,
    ]),
  }
}
