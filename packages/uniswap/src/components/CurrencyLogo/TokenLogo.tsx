import { memo, useState } from 'react'
import { Flex, Loader, Text, UniversalImage, useColorSchemeFromSeed, useSporeColors } from 'ui/src'
import { iconSizes, validColor, zIndexes } from 'ui/src/theme'
import { STATUS_RATIO } from 'uniswap/src/components/CurrencyLogo/CurrencyLogo'
import { NetworkLogo } from 'uniswap/src/components/CurrencyLogo/NetworkLogo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { isTestnetChain } from 'uniswap/src/features/chains/utils'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { normalizeTokenLogoUrl } from 'uniswap/src/utils/normalizeTokenLogoUrl'
import { getLogger } from 'utilities/src/logger/logger'
import { isMobileApp } from 'utilities/src/platform'

interface TokenLogoProps {
  url?: string | null
  /** 主图 404 时按序再试（如 Uniswap assets 本地镜像路径） */
  fallbackSrcs?: string[]
  symbol?: string
  name?: string | null
  chainId?: UniverseChainId | null
  size?: number
  hideNetworkLogo?: boolean
  /** When true, show the chain badge on mainnet (e.g. multichain explore tables). */
  alwaysShowNetworkLogo?: boolean
  networkLogoBorderWidth?: number
  loading?: boolean
}

const TESTNET_BORDER_DIVISOR = 15
const BORDER_OFFSET = 4

export const TokenLogo = memo(function _TokenLogo({
  url,
  fallbackSrcs,
  symbol,
  name,
  chainId,
  size = iconSizes.icon40,
  hideNetworkLogo,
  alwaysShowNetworkLogo,
  networkLogoBorderWidth = isMobileApp ? 2 : 1.5,
  loading,
}: TokenLogoProps): JSX.Element {
  const [showBackground, setShowBackground] = useState(false)

  const colors = useSporeColors()
  const { foreground, background } = useColorSchemeFromSeed(name ?? symbol ?? '')

  const isTestnetToken = chainId && isTestnetChain(chainId)
  const borderWidth = isTestnetToken ? size / TESTNET_BORDER_DIVISOR : 0

  const showNetworkLogo =
    !hideNetworkLogo && chainId && (alwaysShowNetworkLogo || chainId !== UniverseChainId.Mainnet)
  const networkLogoSize = Math.round(size * STATUS_RATIO)

  const borderOffset = isTestnetToken ? BORDER_OFFSET : 0

  const tokenSize = size - borderWidth - borderOffset

  if (loading) {
    return <Loader.Box borderRadius="$roundedFull" height={size} width={size} />
  }

  const fallback = (
    <Flex
      alignItems="center"
      borderRadius="$roundedFull"
      height={tokenSize}
      justifyContent="center"
      px="$spacing8"
      style={{ backgroundColor: background }}
      width={tokenSize}
    >
      <Text
        adjustsFontSizeToFit
        $platform-web={{
          // adjustFontSizeToFit is a react-native-only prop
          fontSize: 10,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'clip',
        }}
        allowFontScaling={false}
        color={validColor(foreground)}
        fontFamily="$button"
        fontSize={17}
        fontWeight="500"
        lineHeight={14}
        minimumFontScale={0.5}
        numberOfLines={1}
      >
        {symbol?.slice(0, 3)}
      </Text>
    </Flex>
  )

  const normalizedUrl = normalizeTokenLogoUrl(url ?? undefined)
  const normalizedFallbackSrcs = (fallbackSrcs ?? [])
    .map((u) => normalizeTokenLogoUrl(u))
    .filter((u): u is string => Boolean(u))

  // 调试日志：追踪 logoUrl 传递
  if (process.env.NODE_ENV === 'development') {
    getLogger().debug('TokenLogo', 'TokenLogo', 'Rendering token image', {
      originalUrl: url,
      normalizedUrl,
      symbol,
      chainId,
      hasUrl: !!normalizedUrl,
    })
  }

  const tokenImage = (
    <UniversalImage
      allowLocalUri={true}
      fallback={fallback}
      fallbackSrcs={normalizedFallbackSrcs}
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
        if (process.env.NODE_ENV === 'development') {
          getLogger().debug('TokenLogo', 'TokenLogo', 'Image loaded successfully', {
            url: normalizedUrl,
            symbol,
          })
        }
        setShowBackground(true)
      }}
    />
  )

  return (
    <Flex
      alignItems="center"
      height={size}
      justifyContent="center"
      testID={TestID.TokenLogo}
      pointerEvents="auto"
      width={size}
      position="relative"
    >
      {isTestnetToken ? null : (
        <Flex
          opacity={showBackground ? 1 : 0}
          height="96%"
          width="96%"
          zIndex={zIndexes.background}
          backgroundColor={colors.white?.val}
          position="absolute"
          top="2%"
          left="2%"
          borderRadius={size / 2}
        />
      )}
      {tokenImage}
      {isTestnetToken && (
        <Flex
          borderRadius={size / 2}
          borderStyle="dashed"
          borderColor="$neutral3"
          borderWidth={borderWidth}
          height={size}
          width={size}
          style={{ boxSizing: 'border-box' }}
          position="absolute"
        />
      )}
      {showNetworkLogo && (
        <Flex bottom={-2} position="absolute" right={-3} zIndex={zIndexes.mask}>
          <NetworkLogo
            borderWidth={networkLogoBorderWidth}
            chainId={chainId}
            size={networkLogoSize}
          />
        </Flex>
      )}
    </Flex>
  )
})
