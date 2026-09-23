import { getAddress } from '@ethersproject/address'
import { describe, expect, it } from '@jest/globals'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  buildNativeUniswapAssetsHttps,
  buildUniswapAssetsMasterLogoUrl,
  buildUniswapEthereumMainnetAssetsLogoUrl,
} from 'uniswap/src/utils/buildPreferredTokenLogoSources.shared'
import { getInitialLogoUrl } from 'uniswap/src/utils/getInitialLogoUrl'
import { isAddress } from 'utilities/src/addresses'

describe('getInitialLogoUrl', () => {
  const USDC_MAINNET = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

  it('returns Uniswap assets HTTPS for Celo wrapped native address', () => {
    const wrapped = nativeOnChain(UniverseChainId.Celo).wrapped.address
    const checksummed = isAddress(wrapped)
    expect(checksummed).not.toBe(false)
    const expected = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Celo,
      (checksummed as string).toLowerCase(),
    )
    expect(expected).toBeTruthy()
    expect(getInitialLogoUrl(wrapped, UniverseChainId.Celo)).toBe(expected)
  })

  it('returns buildNativeUniswapAssetsHttps for DEFAULT_NATIVE_ADDRESS on Polygon when native logo is require id', () => {
    expect(getInitialLogoUrl(DEFAULT_NATIVE_ADDRESS, UniverseChainId.Polygon)).toBe(
      buildNativeUniswapAssetsHttps(UniverseChainId.Polygon),
    )
  })

  it('returns buildNativeUniswapAssetsHttps for mainnet native addresses when native logo is require id', () => {
    const fallback = buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet)
    expect(getInitialLogoUrl(DEFAULT_NATIVE_ADDRESS, UniverseChainId.Mainnet)).toBe(fallback)
    expect(
      getInitialLogoUrl('0x0000000000000000000000000000000000000000', UniverseChainId.Mainnet),
    ).toBe(fallback)
    expect(getInitialLogoUrl(getAddress(DEFAULT_NATIVE_ADDRESS), UniverseChainId.Mainnet)).toBe(
      fallback,
    )
  })

  it('does not treat empty or whitespace-only address as native', () => {
    expect(getInitialLogoUrl('', UniverseChainId.Base)).toBeUndefined()
    expect(getInitialLogoUrl('   ', UniverseChainId.Base)).toBeUndefined()
    expect(getInitialLogoUrl('\t\n', UniverseChainId.Base)).toBeUndefined()
  })

  it('returns backup when address is empty/whitespace and backupImg is set', () => {
    const backup = 'https://tokens.example.com/native-fallback.png'
    expect(getInitialLogoUrl('', UniverseChainId.Base, backup)).toBe(backup)
    expect(getInitialLogoUrl('  ', UniverseChainId.Base, backup)).toBe(backup)
  })

  it('treats NATIVE placeholder like native when chainId is universe', () => {
    const expected = buildNativeUniswapAssetsHttps(UniverseChainId.Base)
    expect(getInitialLogoUrl('NATIVE', UniverseChainId.Base)).toBe(expected)
    expect(getInitialLogoUrl(' native ', UniverseChainId.Base)).toBe(expected)
  })

  it('returns native URL when address is null/undefined with universe chainId (buildNative when logo is require id)', () => {
    expect(getInitialLogoUrl(null, UniverseChainId.Base)).toBe(
      buildNativeUniswapAssetsHttps(UniverseChainId.Base),
    )
    expect(getInitialLogoUrl(undefined, UniverseChainId.Base)).toBe(
      buildNativeUniswapAssetsHttps(UniverseChainId.Base),
    )
  })

  it('uses Uniswap assets GitHub for ERC20 when no backup (same URL as buildUniswapAssetsMasterLogoUrl)', () => {
    const checksummed = isAddress(USDC_MAINNET)
    expect(checksummed).not.toBe(false)
    const expected = buildUniswapAssetsMasterLogoUrl(
      UniverseChainId.Mainnet,
      (checksummed as string).toLowerCase(),
    )
    expect(expected).toBeTruthy()
    expect(getInitialLogoUrl(USDC_MAINNET, UniverseChainId.Mainnet)).toBe(expected)
  })

  it('prefers backupImg over GitHub for ERC20 when backup is a non-empty URL string', () => {
    const backup = 'https://tokens.example.com/usdc.png'
    expect(getInitialLogoUrl(USDC_MAINNET, UniverseChainId.Mainnet, backup)).toBe(backup)
  })

  it('uses Uniswap assets HTTPS when backup is a generic placeholder (normalize strips placeholder)', () => {
    expect(
      getInitialLogoUrl(
        USDC_MAINNET,
        UniverseChainId.Mainnet,
        '/web/token-icons.s3.amazonaws.com/logo.png',
      ),
    ).toBe(
      buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Mainnet,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ),
    )
  })

  it('uses Uniswap assets HTTPS when backup is legacy /web/token-logos/logo.png placeholder', () => {
    expect(
      getInitialLogoUrl(USDC_MAINNET, UniverseChainId.Mainnet, '/web/token-logos/logo.png'),
    ).toBe(
      buildUniswapAssetsMasterLogoUrl(
        UniverseChainId.Mainnet,
        '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      ),
    )
  })

  it('returns backup when address is missing but backupImg is set', () => {
    const backup = 'https://tokens.example.com/fallback.png'
    expect(getInitialLogoUrl(undefined, undefined, backup)).toBe(backup)
    expect(getInitialLogoUrl(null, null, backup)).toBe(backup)
  })

  it('ignores bare symbol backupImg (e.g. ETH) and uses native branding when address is native', () => {
    const expected = buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet)
    expect(getInitialLogoUrl(DEFAULT_NATIVE_ADDRESS, UniverseChainId.Mainnet, 'ETH')).toBe(expected)
    expect(getInitialLogoUrl(undefined, UniverseChainId.Mainnet, 'ETH')).toBe(expected)
  })

  it('returns GitHub URL for valid address without chainId (ethereum assets)', () => {
    const checksummed = isAddress(USDC_MAINNET)
    expect(checksummed).not.toBe(false)
    expect(getInitialLogoUrl(USDC_MAINNET, undefined)).toBe(
      buildUniswapEthereumMainnetAssetsLogoUrl(USDC_MAINNET),
    )
  })

  it('uses ethereum assets GitHub fallback for unknown chainId with ERC20', () => {
    const UNKNOWN_EVM_CHAIN = 999_999_999
    expect(getInitialLogoUrl(USDC_MAINNET, UNKNOWN_EVM_CHAIN)).toBe(
      buildUniswapEthereumMainnetAssetsLogoUrl(USDC_MAINNET),
    )
  })

  it('returns undefined for invalid address when no backup', () => {
    expect(getInitialLogoUrl('not-an-address', UniverseChainId.Mainnet)).toBeUndefined()
    expect(getInitialLogoUrl('0xdead', UniverseChainId.Mainnet)).toBeUndefined()
  })

  it('returns mainnet wrapped native assets HTTPS for native-like placeholders on unknown chainId', () => {
    const expected = buildNativeUniswapAssetsHttps(UniverseChainId.Mainnet)
    expect(expected).toBeTruthy()
    expect(getInitialLogoUrl(DEFAULT_NATIVE_ADDRESS, 999_999_999)).toBe(expected)
    expect(getInitialLogoUrl('0x0000000000000000000000000000000000000000', 999_999_999)).toBe(
      expected,
    )
  })
})
