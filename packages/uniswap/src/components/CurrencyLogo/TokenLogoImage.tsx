import type { Dispatch, SetStateAction } from 'react'
import { UniversalImage } from 'ui/src'
import { zIndexes } from 'ui/src/theme'
import { isDevEnv, readReactAppEnvVar } from 'utilities/src/environment'
import { getLogger } from 'utilities/src/logger/logger'

type TokenLogoImageProps = {
  normalizedUrl: string | undefined
  mergedFallbackSrcs: string[]
  tokenSize: number
  size: number
  fallback: JSX.Element
  symbol?: string
  setShowBackground: Dispatch<SetStateAction<boolean>>
}

export function TokenLogoUniversalImage({
  normalizedUrl,
  mergedFallbackSrcs,
  tokenSize,
  size,
  fallback,
  symbol,
  setShowBackground,
}: TokenLogoImageProps): JSX.Element {
  return (
    <UniversalImage
      allowLocalUri={true}
      fallback={fallback}
      fallbackSrcs={mergedFallbackSrcs}
      size={{ height: tokenSize, width: tokenSize }}
      style={{
        image: {
          borderRadius: size / 2,
          zIndex: zIndexes.default,
        },
      }}
      testID="token-image"
      uri={normalizedUrl}
      onLoad={() => {
        if (isDevEnv() && readReactAppEnvVar('REACT_APP_DEBUG_TOKEN_IMAGES') === '1') {
          getLogger().debug('TokenLogo', 'TokenLogo', 'Image loaded successfully', {
            url: normalizedUrl,
            symbol,
          })
        }
        setShowBackground(true)
      }}
    />
  )
}

export function maybeDebugLogTokenLogoRender(params: {
  url?: string | null
  normalizedUrl: string | undefined
  symbol?: string
  chainId?: unknown
}): void {
  if (isDevEnv() && readReactAppEnvVar('REACT_APP_DEBUG_TOKEN_IMAGES') === '1') {
    getLogger().debug('TokenLogo', 'TokenLogo', 'Rendering token image', {
      originalUrl: params.url,
      normalizedUrl: params.normalizedUrl,
      symbol: params.symbol,
      chainId: params.chainId,
      hasUrl: Boolean(params.normalizedUrl),
    })
  }
}
