/**
 * tokenLogoResolver 单元测试
 * 目的：发现真实问题——守卫「优先级 chain > logo > coingecko」「仅 0x+40hex 查 logo/coingecko」「无效 address 返回 null」等行为；
 * 一旦生产代码被改坏（如放宽正则、漏判空地址），用例应失败。
 *
 * 运行：yarn test --testPathPattern="tokenLogoResolver"
 */

// @ts-nocheck

/* eslint-disable @typescript-eslint/no-explicit-any */

import { beforeEach, describe, expect, it, jest } from '@jest/globals'

import path from 'path'

jest.mock('fs', () => {
  const existsSync = jest.fn()
  const readFileSync = jest.fn()
  const impl = { existsSync, readFileSync }
  return { __esModule: true, default: impl, existsSync, readFileSync }
})

jest.mock('./runtimePaths.js', () => ({
  getBackendWebDir: () => '/mock/web',
  getAppsWebPublicDir: () => '/mock/apps/public',
}))

import fs from 'fs'
import {
  resolveLogoUrlFromJson,
  resolveTokenFromLogoUrl,
  extractCoingeckoImageId,
  clearLogoResolverCacheForTesting,
  LOGO_URIS_FILENAMES,
} from './tokenLogoResolver.js'

type LogoResolverCacheBag = import('./tokenLogoResolver.js').LogoResolverCacheBag

const mockExistsSync = fs.existsSync as jest.MockedFunction<typeof fs.existsSync>
const mockReadFileSync = fs.readFileSync as jest.MockedFunction<typeof fs.readFileSync>

/** 用 path.basename 识别文件名（与 loadJsonAt 中 path.join(dir, filename) 产出一致），跨平台 */
function basename(p: unknown): string {
  return path.basename(String(p))
}

describe('tokenLogoResolver', () => {
  beforeEach(() => {
    clearLogoResolverCacheForTesting()
    mockExistsSync.mockReset()
    mockReadFileSync.mockReset()
    mockExistsSync.mockReturnValue(true)
    mockReadFileSync.mockImplementation((filePath: unknown) => {
      const base = basename(filePath)
      if (base === LOGO_URIS_FILENAMES.CHAIN) {return '{}'}
      if (base === LOGO_URIS_FILENAMES.LOGO) {return '{}'}
      if (base === LOGO_URIS_FILENAMES.COINGECKO) {return '{}'}
      return '{}'
    })
  })

  describe('resolveLogoUrlFromJson', () => {
    it('should return URL from coingecko when chain and logo empty via cache injection', () => {
      const address = '0xdef0123456789abcdef0123456789abcdef01234' // 0x + 40 hex
      const expectedUrl = 'https://coingecko.example/b.png'
      const cache: LogoResolverCacheBag = {
        chain: null,
        logo: null,
        coingecko: { [address]: expectedUrl },
      }
      mockReadFileSync.mockImplementation((p: unknown) => {
        const base = basename(p)
        if (base === LOGO_URIS_FILENAMES.CHAIN) {return '{}'}
        if (base === LOGO_URIS_FILENAMES.LOGO) {return '{}'}
        if (base === LOGO_URIS_FILENAMES.COINGECKO) {return '{}'}
        return '{}'
      })
      const url = resolveLogoUrlFromJson(1, address, cache)
      expect(url).toBe(expectedUrl)
    })

    it('should use injected cache for chain lookup', () => {
      const address = '0xdef0123456789abcdef0123456789abcdef01234' // 0x + 40 hex
      const chainUrl = 'https://chain.example/x.png'
      const cache: LogoResolverCacheBag = {
        chain: { [`1_${address}`]: chainUrl },
        logo: {},
        coingecko: {},
      }
      const url = resolveLogoUrlFromJson(1, address, cache)
      expect(url).toBe(chainUrl)
    })

    it('should return null when address is empty', () => {
      expect(resolveLogoUrlFromJson(1, '')).toBeNull()
      expect(resolveLogoUrlFromJson(1, (null as unknown) as string)).toBeNull()
    })

    it('should return null when address is not a string', () => {
      expect(resolveLogoUrlFromJson(1, (123 as unknown) as string)).toBeNull()
    })

    it('should return URL from chain_logo_uris when key chainId_address exists', () => {
      mockReadFileSync.mockImplementation((p: unknown) => {
        if (basename(p) === LOGO_URIS_FILENAMES.CHAIN)
          {return JSON.stringify({ '1_0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': 'https://example.com/weth.png' })}
        return '{}'
      })
      const url = resolveLogoUrlFromJson(1, '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')
      expect(url).toBe('https://example.com/weth.png')
    })

    it('should return URL from logo_uris when chain_logo_uris has no match and address is valid 0x40', () => {
      mockReadFileSync.mockImplementation((p: unknown) => {
        const base = basename(p)
        if (base === LOGO_URIS_FILENAMES.CHAIN) {return '{}'}
        if (base === LOGO_URIS_FILENAMES.LOGO)
          {return JSON.stringify({ '0xabcdef0123456789abcdef0123456789abcdef01': 'https://logo.example/a.png' })}
        return '{}'
      })
      const url = resolveLogoUrlFromJson(1, '0xabcdef0123456789abcdef0123456789abcdef01')
      expect(url).toBe('https://logo.example/a.png')
    })

    it('should return null when no JSON has matching key', () => {
      mockReadFileSync.mockReturnValue('{}')
      const url = resolveLogoUrlFromJson(1, '0x0000000000000000000000000000000000000001')
      expect(url).toBeNull()
    })

    it('should return null for logo/coingecko when address is not 0x+40hex (guards real behavior)', () => {
      const invalidLengthAddress = '0xdef0123456789abcdef0123456789abcdef012345' // 41 hex -> 不查 logo/coingecko
      const cache: LogoResolverCacheBag = {
        chain: {},
        logo: {},
        coingecko: { [invalidLengthAddress]: 'https://example.com/would-match.png' },
      }
      const url = resolveLogoUrlFromJson(1, invalidLengthAddress, cache)
      expect(url).toBeNull()
    })

    it('should reject non-http(s)/ipfs URLs from map', () => {
      mockReadFileSync.mockImplementation((p: unknown) => {
        if (basename(p) === LOGO_URIS_FILENAMES.CHAIN)
          {return JSON.stringify({ '1_0xaaa0000000000000000000000000000000000001': 'data:image/png;base64,abc' })}
        return '{}'
      })
      const url = resolveLogoUrlFromJson(1, '0xaaa0000000000000000000000000000000000001')
      expect(url).toBeNull()
    })
  })

  describe('extractCoingeckoImageId', () => {
    it('should extract image id from coin-images and assets coingecko hosts', () => {
      expect(
        extractCoingeckoImageId(
          'https://coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png?1764496367',
        ),
      ).toBe('7598')
      expect(
        extractCoingeckoImageId(
          'https://assets.coingecko.com/coins/images/7598/thumb/wrapped_bitcoin_wbtc.png?1548822744',
        ),
      ).toBe('7598')
    })

    it('should return null for non-coingecko URLs', () => {
      expect(extractCoingeckoImageId('https://raw.githubusercontent.com/trustwallet/assets/logo.png')).toBeNull()
    })
  })

  describe('resolveTokenFromLogoUrl', () => {
    it('should resolve WBTC from coin-images URL via coingecko_uris image id', () => {
      const wbtc = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
      const cache: LogoResolverCacheBag = {
        chain: {},
        logo: {},
        coingecko: {
          [wbtc]: 'https://assets.coingecko.com/coins/images/7598/thumb/wrapped_bitcoin_wbtc.png?1548822744',
        },
      }
      const token = resolveTokenFromLogoUrl(
        'https://coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png?1764496367',
        cache,
      )
      expect(token).toEqual({ chainId: 1, address: wbtc })
    })

    it('should prefer chain_logo_uris when image id matches per-chain key', () => {
      const wbtc = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
      const cache: LogoResolverCacheBag = {
        chain: {
          [`8453_${wbtc}`]:
            'https://assets.coingecko.com/coins/images/7598/thumb/wrapped_bitcoin_wbtc.png?1548822744',
        },
        logo: {},
        coingecko: {},
      }
      const token = resolveTokenFromLogoUrl(
        'https://coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png',
        cache,
      )
      expect(token).toEqual({ chainId: 8453, address: wbtc })
    })
  })
})
