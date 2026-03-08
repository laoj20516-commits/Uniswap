import { approvedERC20 } from 'pages/Landing/assets/approvedTokens'
import { Flex } from 'ui/src'
import { TokenLogo } from 'uniswap/src/components/CurrencyLogo/TokenLogo'
import { fromGraphQLChain } from 'uniswap/src/features/chains/utils'
import { getProxiedImageUrl } from 'uniswap/src/utils/getProxiedImageUrl'

const TOKEN_SIZE = 40

const scrollKeyframes = `
  @keyframes scroll {
    0% {
      transform: translateX(0);
    }
    100% {
      transform: translateX(calc(-50%));
    }
  }
`

function Tokens() {
  return approvedERC20.map((token) => {
    const chainId = fromGraphQLChain(token.chain) ?? undefined
    const proxiedLogoUrl =
      getProxiedImageUrl(token.logoUrl, { chainId, address: token.address }) || token.logoUrl
    return (
      <Flex key={token.address} mr="$gap32">
        <TokenLogo url={proxiedLogoUrl} symbol={token.symbol} size={TOKEN_SIZE} />
      </Flex>
    )
  })
}

export function TokenCarousel() {
  return (
    <>
      <style>{scrollKeyframes}</style>
      <Flex height={TOKEN_SIZE} width="100%" overflow="hidden">
        <Flex
          position="absolute"
          height="100%"
          top={0}
          left={0}
          right={0}
          bottom={0}
          zIndex={1}
          style={{
            background:
              'linear-gradient(90deg, var(--surface1) 0%, var(--transparent) 40%, var(--transparent) 60%, var(--surface1) 100%)',
          }}
        />
        <Flex
          row
          position="absolute"
          top="0"
          left="0"
          style={{ animation: 'scroll 90s linear infinite' }}
        >
          <Tokens />
          {/* Duplicate circles to make the scrolling look continuous */}
          <Tokens />
        </Flex>
      </Flex>
    </>
  )
}
