import { normalizeTokenLogoUrl } from 'components/Logo/normalizeTokenLogoUrl'
import QueryTokenLogo from 'components/Logo/QueryTokenLogo'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import type { GqlSearchToken } from 'graphql/data/SearchTokens'
import type { TokenStat } from 'state/explore/types'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TokenStandard } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

/** 1×1 PNG data URL — 不发起网络请求，避免 Jest 中 img onError 噪声 */
const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** viem / sdk-core 校验通过的 checksummed 地址（小写会触发 gqlToCurrency 抛错） */
const USDC_MAINNET_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const USDC_ARBITRUM_ONE_ADDRESS = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831'

function createTokenStat(overrides: Partial<TokenStat> = {}): TokenStat {
  const base = {
    chain: 'ethereum',
    address: USDC_MAINNET_ADDRESS,
    symbol: 'USDC',
    name: 'USD Coin',
    volume: { value: 1, currency: 'USD' } as TokenStat['volume'],
  } satisfies Partial<TokenStat>
  return { ...base, ...overrides } as TokenStat
}

describe('normalizeTokenLogoUrl', () => {
  it('should return undefined when url is undefined', () => {
    expect(normalizeTokenLogoUrl(undefined)).toBeUndefined()
  })

  it('should return undefined when url is null', () => {
    expect(normalizeTokenLogoUrl(null)).toBeUndefined()
  })

  it('should return undefined when url is empty or whitespace only', () => {
    expect(normalizeTokenLogoUrl('')).toBeUndefined()
    expect(normalizeTokenLogoUrl('   ')).toBeUndefined()
    expect(normalizeTokenLogoUrl('\t\n')).toBeUndefined()
  })

  it('should return undefined for legacy relative placeholder path', () => {
    expect(normalizeTokenLogoUrl('/web/token-logos/logo.png')).toBeUndefined()
  })

  it('should return undefined for same placeholder with leading/trailing spaces', () => {
    expect(normalizeTokenLogoUrl('  /web/token-logos/logo.png  ')).toBeUndefined()
  })

  it('should return undefined when absolute URL pathname is the legacy placeholder', () => {
    expect(normalizeTokenLogoUrl('http://localhost:3000/web/token-logos/logo.png')).toBeUndefined()
    expect(normalizeTokenLogoUrl('https://cdn.example.com/web/token-logos/logo.png')).toBeUndefined()
  })

  it('should preserve non-placeholder http(s) logo URLs', () => {
    expect(normalizeTokenLogoUrl('https://coin-images.coingecko.com/coins/images/6319/large/USDC.png')).toBe(
      'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png',
    )
  })

  it('should preserve other local token-logos paths', () => {
    expect(normalizeTokenLogoUrl('/web/token-logos/1_native.png')).toBe('/web/token-logos/1_native.png')
    expect(normalizeTokenLogoUrl('/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png')).toBe(
      '/web/token-logos/1_0xa0b86991c6218b36c1d19D4a2e9eb0ce3606eb48.png',
    )
  })

  it('should preserve data URLs', () => {
    expect(normalizeTokenLogoUrl(ONE_PX_PNG_DATA_URI)).toBe(ONE_PX_PNG_DATA_URI)
  })
})

describe('QueryTokenLogo', () => {
  it('should render TokenStat with real logo URL as an image (data URI, no network)', async () => {
    const { container } = await renderAndFlush(
      <QueryTokenLogo
        token={createTokenStat({
          address: USDC_MAINNET_ADDRESS,
          symbol: 'USDC',
          logo: ONE_PX_PNG_DATA_URI,
        })}
      />,
    )

    const img = container.querySelector<HTMLImageElement>('img[src^="data:image/png"]')
    expect(img).not.toBeNull()
    expect(img).toHaveAttribute('src', ONE_PX_PNG_DATA_URI)
  })

  it('should treat legacy /web/token-logos/logo.png as no logo and show symbol fallback for TokenStat', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={createTokenStat({
          address: USDC_MAINNET_ADDRESS,
          symbol: 'USDC',
          logo: '/web/token-logos/logo.png',
        })}
      />,
    )

    expect(screen.queryByTestId('img-token-image')).not.toBeInTheDocument()
    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should treat absolute URL to legacy placeholder as no logo for TokenStat', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={createTokenStat({
          address: USDC_MAINNET_ADDRESS,
          symbol: 'ABC',
          logo: 'https://example.com/web/token-logos/logo.png',
        })}
      />,
    )

    expect(screen.queryByTestId('img-token-image')).not.toBeInTheDocument()
    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should render native TokenStat using real native currency (no token list mocks)', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={createTokenStat({
          address: NATIVE_CHAIN_ID,
          chain: 'ethereum',
          symbol: 'ETH',
          logo: '/web/token-logos/logo.png',
        })}
      />,
    )

    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should render without token prop using real providers', async () => {
    const { container } = await renderAndFlush(<QueryTokenLogo />)

    expect(container.firstChild).toBeTruthy()
    expect(screen.queryByTestId('token-logo')).toBeNull()
  })

  it('should render GqlSearchToken with real gqlToCurrency and providers (smoke)', async () => {
    const gqlToken = {
      __typename: 'Token' as const,
      id: `ethereum_${USDC_MAINNET_ADDRESS.toLowerCase()}`,
      chain: 'ETHEREUM',
      address: USDC_MAINNET_ADDRESS,
      decimals: 6,
      symbol: 'USDC',
      name: 'USD Coin',
      standard: TokenStandard.Erc20,
      project: {
        __typename: 'TokenProject' as const,
        id: 'usdc-project',
        name: 'USD Coin',
        logo: {
          __typename: 'Image' as const,
          id: 'logo-id',
          url: ONE_PX_PNG_DATA_URI,
        },
      },
    } as unknown as GqlSearchToken

    await renderAndFlush(<QueryTokenLogo token={gqlToken} />)

    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should default chain to Mainnet when token chain is missing', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={
          createTokenStat({
            address: USDC_MAINNET_ADDRESS,
            chain: '' as unknown as string,
            symbol: 'USDC',
            logo: ONE_PX_PNG_DATA_URI,
          })
        }
      />,
    )

    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should respect Arbitrum chain from TokenStat url param', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={createTokenStat({
          chain: 'arbitrum',
          address: USDC_MAINNET_ADDRESS,
          symbol: 'USDC',
          logo: ONE_PX_PNG_DATA_URI,
        })}
      />,
    )

    const logo = screen.getByTestId('token-logo')
    expect(logo).toBeInTheDocument()
    expect(screen.getByTestId('network-logo')).toBeInTheDocument()
  })

  it('should map graphql chain id when using GqlSearchToken on Arbitrum', async () => {
    const gqlArbUsdc = {
      __typename: 'Token' as const,
      id: `arbitrum_${USDC_ARBITRUM_ONE_ADDRESS.toLowerCase()}`,
      chain: 'ARBITRUM',
      address: USDC_ARBITRUM_ONE_ADDRESS,
      decimals: 6,
      symbol: 'USDC',
      standard: TokenStandard.Erc20,
      project: {
        __typename: 'TokenProject' as const,
        id: 'p',
        logo: { __typename: 'Image' as const, id: 'l', url: ONE_PX_PNG_DATA_URI },
      },
    } as unknown as GqlSearchToken

    await renderAndFlush(<QueryTokenLogo token={gqlArbUsdc} />)

    expect(screen.getByTestId('network-logo')).toBeInTheDocument()
  })

})
