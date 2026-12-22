import { NATIVE_CHAIN_ID } from 'constants/tokens'
import type { TokenStat } from 'state/explore/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { buildUniswapAssetsMasterLogoUrl } from 'uniswap/src/utils/buildPreferredTokenLogoSources'
import { resolveQueryTokenLogo } from 'components/Logo/queryTokenLogoResolve'
import { isLocalTokenLogosPreferred } from 'utilities/src/tokens/localTokenLogosEnv'

jest.mock('utilities/src/tokens/localTokenLogosEnv', () => ({
  isLocalTokenLogosPreferred: jest.fn(() => false),
}))

const mockIsLocalTokenLogosPreferred = isLocalTokenLogosPreferred as jest.MockedFunction<
  typeof isLocalTokenLogosPreferred
>

const ONE_PX_PNG_DATA_URI =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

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

describe('resolveQueryTokenLogo (production pipeline, no React)', () => {
  beforeEach(() => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(false)
  })

  it('TokenStat ERC20 + data URI: uses token-stat-erc20 and keeps normalized URI', () => {
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({ logo: ONE_PX_PNG_DATA_URI }),
    })
    expect(r.kind).toBe('token-stat-erc20')
    if (r.kind !== 'token-stat-erc20') {
      return
    }
    expect(r.uri).toBe(ONE_PX_PNG_DATA_URI)
  })

  it('TokenStat ERC20 + data URI: keeps inline data URI when REACT_APP_USE_LOCAL_TOKEN_LOGOS is on (no invented /web paths)', () => {
    mockIsLocalTokenLogosPreferred.mockReturnValue(true)
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({ logo: ONE_PX_PNG_DATA_URI }),
    })
    expect(r.kind).toBe('token-stat-erc20')
    if (r.kind !== 'token-stat-erc20') {
      return
    }
    // Sparse-mirror rule (`buildPreferredTokenLogoSources`): only use API-supplied URLs;
    // do not invent `/web/token-logos/{chain}_{addr}` when the backend sent an inline logo.
    expect(r.uri).toBe(ONE_PX_PNG_DATA_URI)
    expect(r.fallbackSrcs).toBeUndefined()
  })

  it('TokenStat ERC20 + generic /web/token-icons…/logo.png: primary uri is Uniswap assets GitHub (placeholder → real asset)', () => {
    const expectedPrimary = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      USDC_MAINNET_ADDRESS.toLowerCase(),
    )
    expect(expectedPrimary).toBeTruthy()
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({ logo: '/web/token-icons.s3.amazonaws.com/logo.png' }),
    })
    expect(r.kind).toBe('token-stat-erc20')
    if (r.kind !== 'token-stat-erc20') {
      return
    }
    expect(r.uri).toBe(expectedPrimary)
    expect(r.fallbackSrcs).toBeUndefined()
  })

  it('TokenStat ERC20 + generic /web/token-logos/logo.png: primary uri is Uniswap assets GitHub (placeholder → real asset)', () => {
    const expectedPrimary = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      USDC_MAINNET_ADDRESS.toLowerCase(),
    )
    expect(expectedPrimary).toBeTruthy()
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({ logo: '/web/token-logos/logo.png' }),
    })
    expect(r.kind).toBe('token-stat-erc20')
    if (r.kind !== 'token-stat-erc20') {
      return
    }
    expect(r.uri).toBe(expectedPrimary)
    expect(r.fallbackSrcs).toBeUndefined()
  })

  it('TokenStat ERC20 + absolute URL to /web/token-logos/logo.png: resolves via checksummed address to Uniswap assets GitHub', () => {
    const sampleLogoUrl = 'https://example.com/web/token-logos/logo.png'
    const expectedPrimary = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      USDC_MAINNET_ADDRESS.toLowerCase(),
    )
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({
        address: USDC_MAINNET_ADDRESS,
        symbol: 'ABC',
        logo: sampleLogoUrl,
      }),
    })
    expect(r.kind).toBe('token-stat-erc20')
    if (r.kind !== 'token-stat-erc20') {
      return
    }
    expect(r.uri).toBe(expectedPrimary)
  })

  it('native TokenStat: generic placeholder logo normalizes away (portfolio imageUrl undefined)', () => {
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({
        address: NATIVE_CHAIN_ID,
        chain: 'ethereum',
        symbol: 'ETH',
        logo: '/web/token-logos/logo.png',
      }),
    })
    expect(r.kind).toBe('portfolio')
    if (r.kind !== 'portfolio') {
      return
    }
    expect(r.imageUrl).toBeUndefined()
  })

  it('non-checksummed TokenStat with remaining logoUrl: token-stat-url-only uses buildPreferredTokenLogoSourcesFromUrl', () => {
    const r = resolveQueryTokenLogo({
      chainId: UniverseChainId.Mainnet,
      token: createTokenStat({
        address: '0xdead',
        symbol: 'X',
        logo: ONE_PX_PNG_DATA_URI,
      }),
    })
    expect(r.kind).toBe('token-stat-url-only')
    if (r.kind !== 'token-stat-url-only') {
      return
    }
    expect(r.uri).toBe(ONE_PX_PNG_DATA_URI)
  })
})
