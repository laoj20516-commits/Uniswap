import { DEFAULT_NATIVE_PLACEHOLDER_ADDRESS, NATIVE_CHAIN_ID } from 'constants/tokens'
import {
  CLOUD_API_IMAGE_POOLS_PREFIX,
  CLOUD_API_IMAGE_TOKENS_PREFIX,
  buildExplorePoolPagePath,
  buildExploreTokenPagePath,
  buildPoolMetaCacheKey,
  buildPoolOgImagePath,
  buildPoolOgImageUrl,
  buildTokenMetaCacheKey,
  buildTokenOgImagePath,
  buildTokenOgImageUrl,
  isCloudFunctionApiPathname,
  exploreUrlParamToGraphqlChain,
  isExploreChainUrlParam,
  normalizeLoopbackOrigin,
  normalizeOgTokenPathSegment,
  tokenGraphqlAddressFromPath,
} from 'shared-cloud/cloudApiPaths'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import {
  isInvalidExplorePoolMetaPath,
  isInvalidExploreTokenMetaPath,
} from 'shared-cloud/metaPathValidation'

describe('cloudApiPaths', () => {
  it('should build OG image paths and URLs', () => {
    expect(buildPoolOgImagePath('ethereum', '0xabc')).toBe('/api/image/pools/ethereum/0xabc')
    expect(buildTokenOgImagePath('ethereum', NATIVE_CHAIN_ID)).toBe(
      `/api/image/tokens/ethereum/${NATIVE_CHAIN_ID}`,
    )
    expect(buildPoolOgImageUrl('http://localhost:3000', 'base', '0x1')).toBe(
      'http://localhost:3000/api/image/pools/base/0x1',
    )
    expect(buildTokenOgImageUrl('http://localhost:3000/', 'polygon', '0x2')).toBe(
      'http://localhost:3000/api/image/tokens/polygon/0x2',
    )
  })

  it('should align explore page paths with SPA paths.ts', () => {
    expect(buildExplorePoolPagePath('ethereum', '0xpool')).toBe('/explore/pools/ethereum/0xpool')
    expect(buildExploreTokenPagePath('ethereum', '0xtoken')).toBe('/explore/tokens/ethereum/0xtoken')
  })

  it('should normalize native path segments for OG URLs and cache keys', () => {
    expect(normalizeOgTokenPathSegment(NATIVE_CHAIN_ID)).toBe(NATIVE_CHAIN_ID)
    expect(normalizeOgTokenPathSegment(DEFAULT_NATIVE_PLACEHOLDER_ADDRESS)).toBe(NATIVE_CHAIN_ID)
    expect(normalizeOgTokenPathSegment('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
    expect(buildTokenMetaCacheKey('http://localhost:3000', 'Ethereum', DEFAULT_NATIVE_PLACEHOLDER_ADDRESS)).toBe(
      `http://localhost:3000/tokens/ethereum/${NATIVE_CHAIN_ID}`,
    )
    expect(buildPoolMetaCacheKey('http://localhost:3000/', 'base', '0xpool')).toBe(
      'http://localhost:3000/pools/base/0xpool',
    )
  })

  it('should map path segments to GraphQL token address variables', () => {
    expect(tokenGraphqlAddressFromPath('ethereum', NATIVE_CHAIN_ID)).toBeNull()
    expect(tokenGraphqlAddressFromPath('polygon', NATIVE_CHAIN_ID)).toBe(
      '0x0000000000000000000000000000000000001010',
    )
    expect(tokenGraphqlAddressFromPath('ethereum', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')).toBe(
      '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    )
  })

  it('should canonicalize loopback origins for cache keys', () => {
    expect(normalizeLoopbackOrigin('http://127.0.0.1:3000')).toBe('http://localhost:3000')
    expect(buildTokenMetaCacheKey('http://127.0.0.1:3000', 'ethereum', NATIVE_CHAIN_ID)).toBe(
      `http://localhost:3000/tokens/ethereum/${NATIVE_CHAIN_ID}`,
    )
  })

  it('should validate explore chain URL params', () => {
    expect(isExploreChainUrlParam('ethereum')).toBe(true)
    expect(isExploreChainUrlParam('ethereun')).toBe(false)
    expect(isExploreChainUrlParam('invalidnetwork')).toBe(false)
  })

  it('should map explore urlParams to GraphQL Chain enum', () => {
    expect(exploreUrlParamToGraphqlChain('ethereum')).toBe(Chain.Ethereum)
    expect(exploreUrlParamToGraphqlChain('monad')).toBe(Chain.Monad)
    expect(exploreUrlParamToGraphqlChain('unichain_sepolia')).toBe(Chain.AstrochainSepolia)
    expect(exploreUrlParamToGraphqlChain('UNICHAIN_SEPOLIA')).toBeNull()
  })

  it('should detect dedicated function API pathnames', () => {
    expect(isCloudFunctionApiPathname(`${CLOUD_API_IMAGE_POOLS_PREFIX}/ethereum/0x0`)).toBe(true)
    expect(isCloudFunctionApiPathname(`${CLOUD_API_IMAGE_TOKENS_PREFIX}/ethereum/${NATIVE_CHAIN_ID}`)).toBe(
      true,
    )
    expect(isCloudFunctionApiPathname('/api/config/diagnostics')).toBe(true)
    expect(isCloudFunctionApiPathname('/api/permit2/health')).toBe(false)
    expect(isCloudFunctionApiPathname('/explore')).toBe(false)
  })

  it('should flag invalid explore meta paths before GraphQL (cloud + backend contract)', () => {
    expect(isInvalidExploreTokenMetaPath('ethereum', '0x0')).toBe(true)
    expect(isInvalidExploreTokenMetaPath('ethereun', NATIVE_CHAIN_ID)).toBe(true)
    expect(isInvalidExploreTokenMetaPath('potato', NATIVE_CHAIN_ID)).toBe(true)
    expect(isInvalidExploreTokenMetaPath('ethereum', NATIVE_CHAIN_ID)).toBe(false)
    expect(
      isInvalidExploreTokenMetaPath('ethereum', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
    ).toBe(false)

    expect(isInvalidExplorePoolMetaPath('optimism', '0x0')).toBe(true)
    expect(
      isInvalidExplorePoolMetaPath('ethereum', '0xCBCdF9626bC03E24f779434178A73a0B4bad62eD'),
    ).toBe(false)
  })
})
