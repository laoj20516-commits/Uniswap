/**
 * useColor / useSrcColor：边界 mock（theme、useCurrencyInfo、useExtractedTokenColor）；
 * CoinGecko → /web 镜像用真实 `webMirrorPath` + `coingeckoLogoUrlForColorExtraction`。
 */
import { renderHook } from 'test-utils/renderHookUnit'
import { Token } from '@uniswap/sdk-core'
import { useTheme } from 'lib/styled-components'
import {
  coingeckoLogoUrlForColorExtraction,
  useColor,
  useSrcColor,
} from 'hooks/useColor'
import { mocked } from 'test-utils/mocked'
import { DAI } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useCurrencyInfo } from 'hooks/Tokens'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { useExtractedTokenColor } from 'ui/src/utils/colors'
import {
  assetsCoingeckoHttpsToWebMirrorPath,
  coinImagesCoingeckoHttpsToWebMirrorPath,
} from 'utilities/src/format/webMirrorPath'

const THEME_ACCENT = '#FF007A'
const THEME_SURFACE = '#131313'

jest.mock('lib/styled-components', () => ({
  useTheme: jest.fn(),
}))

jest.mock('hooks/Tokens', () => ({
  useCurrencyInfo: jest.fn(),
}))

jest.mock('ui/src/utils/colors', () => ({
  useExtractedTokenColor: jest.fn(),
}))

const COIN_IMAGES_USDC =
  'https://coin-images.coingecko.com/coins/images/6319/large/USDC.png?1769615602'
const COIN_IMAGES_MIRROR =
  coinImagesCoingeckoHttpsToWebMirrorPath(COIN_IMAGES_USDC)!
const ASSETS_COINGECKO =
  'https://assets.coingecko.com/coins/images/25101/thumb/nxusd-logo.png'
const ASSETS_MIRROR = assetsCoingeckoHttpsToWebMirrorPath(ASSETS_COINGECKO)!
const GENERIC_LOGO = 'https://example.com/token.png'

describe('coingeckoLogoUrlForColorExtraction', () => {
  it('should return undefined for undefined src', () => {
    expect(coingeckoLogoUrlForColorExtraction(undefined)).toBeUndefined()
  })

  it('should map coin-images.coingecko.com to /web mirror', () => {
    expect(coingeckoLogoUrlForColorExtraction(COIN_IMAGES_USDC)).toBe(COIN_IMAGES_MIRROR)
  })

  it('should map assets.coingecko.com to /web mirror', () => {
    expect(coingeckoLogoUrlForColorExtraction(ASSETS_COINGECKO)).toBe(ASSETS_MIRROR)
  })

  it('should leave non-Coingecko URLs unchanged', () => {
    expect(coingeckoLogoUrlForColorExtraction(GENERIC_LOGO)).toBe(GENERIC_LOGO)
  })
})

describe('useSrcColor', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useTheme).mockReturnValue({
      accent1: THEME_ACCENT,
      surface1: THEME_SURFACE,
    } as ReturnType<typeof useTheme>)
    mocked(useExtractedTokenColor).mockReturnValue({
      tokenColor: '#AABBCC',
      tokenColorLoading: false,
    })
  })

  it('should pass mirrored src to useExtractedTokenColor', () => {
    renderHook(() => useSrcColor(COIN_IMAGES_USDC, 'USD Coin'))

    expect(useExtractedTokenColor).toHaveBeenCalledWith(
      COIN_IMAGES_MIRROR,
      'USD Coin',
      THEME_SURFACE,
      THEME_ACCENT,
    )
  })

  it('should pass undefined src through', () => {
    renderHook(() => useSrcColor(undefined, 'Ether'))

    expect(useExtractedTokenColor).toHaveBeenCalledWith(
      undefined,
      'Ether',
      THEME_SURFACE,
      THEME_ACCENT,
    )
  })

  it('should use custom backgroundColor when provided', () => {
    const customBg = '#222222'
    renderHook(() => useSrcColor(GENERIC_LOGO, 'Example', customBg))

    expect(useExtractedTokenColor).toHaveBeenCalledWith(
      GENERIC_LOGO,
      'Example',
      customBg,
      THEME_ACCENT,
    )
  })

  it('should return tokenColor from useExtractedTokenColor', () => {
    const { result } = renderHook(() => useSrcColor(GENERIC_LOGO, 'Example'))

    expect(result.current.tokenColor).toBe('#AABBCC')
    expect(result.current.tokenColorLoading).toBe(false)
  })
})

describe('useColor', () => {
  const daiCurrency = new Token(
    UniverseChainId.Mainnet,
    DAI.address,
    DAI.decimals,
    DAI.symbol,
    DAI.name,
  )
  const expectedCurrencyId = currencyId(daiCurrency)

  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useTheme).mockReturnValue({
      accent1: THEME_ACCENT,
      surface1: THEME_SURFACE,
    } as ReturnType<typeof useTheme>)
    mocked(useExtractedTokenColor).mockReturnValue({
      tokenColor: '#112233',
      tokenColorLoading: false,
    })
  })

  it('should call useCurrencyInfo with the Currency instance (hooks/Tokens overload)', () => {
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: expectedCurrencyId,
      logoUrl: GENERIC_LOGO,
      currency: daiCurrency,
    })

    renderHook(() => useColor(daiCurrency))

    expect(useCurrencyInfo).toHaveBeenCalledWith(daiCurrency)
    expect(expectedCurrencyId).toBe(`${UniverseChainId.Mainnet}-${DAI.address}`)
  })

  it('should pipe logoUrl through Coingecko mirror into useExtractedTokenColor', () => {
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: expectedCurrencyId,
      logoUrl: COIN_IMAGES_USDC,
      currency: daiCurrency,
    })

    renderHook(() => useColor(daiCurrency))

    expect(useExtractedTokenColor).toHaveBeenCalledWith(
      COIN_IMAGES_MIRROR,
      DAI.name,
      THEME_SURFACE,
      THEME_ACCENT,
    )
  })

  it('should use contrastSettings.backgroundColor for extraction', () => {
    const contrastBg = '#0a0a0a'
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: expectedCurrencyId,
      logoUrl: GENERIC_LOGO,
      currency: daiCurrency,
    })

    renderHook(() => useColor(daiCurrency, { backgroundColor: contrastBg, darkMode: true }))

    expect(useExtractedTokenColor).toHaveBeenCalledWith(
      GENERIC_LOGO,
      DAI.name,
      contrastBg,
      THEME_ACCENT,
    )
  })

  it('should fall back to theme.accent1 when extracted tokenColor is null', () => {
    mocked(useCurrencyInfo).mockReturnValue(undefined)
    mocked(useExtractedTokenColor).mockReturnValue({
      tokenColor: null,
      tokenColorLoading: false,
    })

    const { result } = renderHook(() => useColor(daiCurrency))

    expect(result.current).toBe(THEME_ACCENT)
  })

  it('should return extracted tokenColor when present', () => {
    mocked(useCurrencyInfo).mockReturnValue({
      currencyId: expectedCurrencyId,
      logoUrl: GENERIC_LOGO,
      currency: daiCurrency,
    })

    const { result } = renderHook(() => useColor(daiCurrency))

    expect(result.current).toBe('#112233')
  })

  it('should query useCurrencyInfo with undefined when currency is undefined', () => {
    mocked(useCurrencyInfo).mockReturnValue(undefined)
    mocked(useExtractedTokenColor).mockReturnValue({
      tokenColor: null,
      tokenColorLoading: false,
    })

    const { result } = renderHook(() => useColor(undefined))

    expect(useCurrencyInfo).toHaveBeenCalledWith(undefined)
    expect(result.current).toBe(THEME_ACCENT)
  })
})
