import QueryTokenLogo from 'components/Logo/QueryTokenLogo'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import type { TokenStat } from 'state/explore/types'
import {
  createUsdcArbitrumGqlSearchToken,
  createUsdcMainnetGqlSearchToken,
} from 'test-utils/gqlSearchTokenFixtures'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/** 1×1 PNG data URL — 不发起网络请求，避免 Jest 中 img onError 噪声 */
const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

/** viem / sdk-core 校验通过的 checksummed 地址（小写会触发 gqlToCurrency 抛错） */
const USDC_MAINNET_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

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
    await renderAndFlush(<QueryTokenLogo token={createUsdcMainnetGqlSearchToken(ONE_PX_PNG_DATA_URI)} />)

    expect(screen.getByTestId('token-logo')).toBeInTheDocument()
  })

  it('should default chain to Mainnet when token chain is missing', async () => {
    await renderAndFlush(
      <QueryTokenLogo
        token={
          createTokenStat({
            address: USDC_MAINNET_ADDRESS,
            chain: '',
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
    expect(screen.getByTestId(TestID.NetworkLogo)).toBeInTheDocument()
  })

  it('should map graphql chain id when using GqlSearchToken on Arbitrum', async () => {
    await renderAndFlush(<QueryTokenLogo token={createUsdcArbitrumGqlSearchToken(ONE_PX_PNG_DATA_URI)} />)

    expect(screen.getByTestId(TestID.NetworkLogo)).toBeInTheDocument()
  })
})
