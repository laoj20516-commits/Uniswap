import { describe, expect, it } from '@jest/globals'
import {
  DEFAULT_NATIVE_ADDRESS,
  SOLANA_WRAPPED_SOL_ADDRESS,
} from '../../constants/addressSentinels.js'
import { CacheLayer } from '../../interfaces/CacheLayer.js'
import { Chain } from '../../types/chain.js'
import {
  Currency,
  HistoryDuration,
  ProtocolVersion,
  SubscriptionType,
  TokenStandard,
} from '../../types/graphql.js'
import type { QueryConvertArgs } from '../../types/graphql.queries.js'
import {
  CACHE_TYPE_TO_KEY_PREFIX,
  CacheKeyBuilder,
  CacheKeys,
  CacheKeyTypeEnum,
  CLEANUP_NAME_TO_KEY_PREFIX,
  CURRENCY_ETH_BUNDLE_KEY,
  generateCacheKey,
  META_CACHE_NAME,
  SUPPORTED_QUERY_FIELD_KEYS,
  SWAPPABLE_TOKENS_KEY_PREFIX,
} from './CacheKeyBuilder.js'

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'

describe('CacheKeyBuilder', () => {
  describe('exports and maps', () => {
    it('should expose stable bundle and meta constants', () => {
      expect(CURRENCY_ETH_BUNDLE_KEY).toBe('currency:ETH')
      expect(SWAPPABLE_TOKENS_KEY_PREFIX).toBe('swappableTokens')
      expect(META_CACHE_NAME).toBe('functions-cache')
    })

    it('should extend cleanup map from cache type map', () => {
      expect(CLEANUP_NAME_TO_KEY_PREFIX.EXPLORE_STATS).toBe(CACHE_TYPE_TO_KEY_PREFIX.EXPLORE_STATS)
      expect(CLEANUP_NAME_TO_KEY_PREFIX.token).toBe(CacheKeyTypeEnum.TOKEN)
    })

    it('should list supported query field keys for cleanup alignment', () => {
      expect(SUPPORTED_QUERY_FIELD_KEYS).toContain('token')
      expect(SUPPORTED_QUERY_FIELD_KEYS).toContain('exploreStats')
      expect(SUPPORTED_QUERY_FIELD_KEYS).toContain('historicalProtocolVolume')
      expect(SUPPORTED_QUERY_FIELD_KEYS).toContain('convert')
    })
  })

  describe('normalizeChain', () => {
    it('should throw when chain is missing', () => {
      expect(() => CacheKeyBuilder.normalizeChain('' as Chain)).toThrow(/chain is required/)
    })

    it('should return uppercased chain string', () => {
      expect(CacheKeyBuilder.normalizeChain(Chain.Ethereum)).toBe('ETHEREUM')
      expect(CacheKeys.normalizeChain(Chain.Polygon)).toBe('POLYGON')
    })

    it('should coerce numeric chainId string "1" to ETHEREUM', () => {
      expect(CacheKeyBuilder.normalizeChain('1' as Chain)).toBe('ETHEREUM')
    })
  })

  describe('tokenProject / tokenProjectTokens with legacy chainId projectId', () => {
    it('should coerce projectId "1:address" to ETHEREUM cache key', () => {
      const addr = USDC_MAINNET.toLowerCase()
      expect(CacheKeys.tokenProject({ projectId: `1:${USDC_MAINNET}` })).toBe(
        `TokenProject:ETHEREUM:${addr}`,
      )
      expect(CacheKeys.tokenProjectTokens({ projectId: `1:${USDC_MAINNET}` })).toBe(
        `Token:tokens:ETHEREUM:${addr}`,
      )
      expect(
        CacheKeys.tokenProjectMarkets({
          projectId: `1:${USDC_MAINNET}`,
          currencies: [Currency.Usd],
        }),
      ).toBe(`tokenProjectMarkets:ETHEREUM:${addr}:currencies:USD`)
    })

    it('should not throw when building keys from chainId-in-chain', () => {
      expect(() =>
        CacheKeys.tokenProject({ chain: '1' as Chain, address: USDC_MAINNET }),
      ).not.toThrow()
      expect(CacheKeys.tokenProject({ chain: '1' as Chain, address: USDC_MAINNET })).toBe(
        `TokenProject:ETHEREUM:${USDC_MAINNET.toLowerCase()}`,
      )
    })
  })

  describe('token', () => {
    it('should build Token cache key with normalized chain and lowercase address', () => {
      const key = CacheKeyBuilder.token({
        chain: Chain.Ethereum,
        address: USDC_MAINNET.toUpperCase(),
      })
      expect(key).toBe(`Token:ETHEREUM:${USDC_MAINNET.toLowerCase()}`)
    })

    it('should mirror empty address for native-like requests', () => {
      const key = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: '' })
      expect(key).toBe('Token:ETHEREUM:')
    })

    it('should collapse native address variants to the same Ethereum key', () => {
      const expected = 'Token:ETHEREUM:'
      expect(CacheKeyBuilder.token({ chain: Chain.Ethereum, address: '' })).toBe(expected)
      expect(CacheKeyBuilder.token({ chain: Chain.Ethereum, address: undefined })).toBe(expected)
      expect(CacheKeyBuilder.token({ chain: Chain.Ethereum, address: TokenStandard.Native })).toBe(
        expected,
      )
      expect(
        CacheKeyBuilder.token({ chain: Chain.Ethereum, address: DEFAULT_NATIVE_ADDRESS }),
      ).toBe(expected)
      expect(
        CacheKeyBuilder.token({
          chain: Chain.Ethereum,
          address: DEFAULT_NATIVE_ADDRESS.toUpperCase(),
        }),
      ).toBe(expected)
    })

    it('should collapse Solana native and empty address to the same key', () => {
      const expected = 'Token:SOLANA:'
      expect(CacheKeyBuilder.token({ chain: Chain.Solana, address: '' })).toBe(expected)
      expect(CacheKeyBuilder.token({ chain: Chain.Solana, address: undefined })).toBe(expected)
      expect(
        CacheKeyBuilder.token({ chain: Chain.Solana, address: SOLANA_WRAPPED_SOL_ADDRESS }),
      ).toBe(expected)
    })

    it('should keep non-native ERC20 address distinct from native key', () => {
      const usdcKey = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: USDC_MAINNET })
      const nativeKey = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: undefined })
      expect(usdcKey).toBe(`Token:ETHEREUM:${USDC_MAINNET.toLowerCase()}`)
      expect(nativeKey).toBe('Token:ETHEREUM:')
      expect(usdcKey).not.toBe(nativeKey)
    })
  })

  describe('tokenProject', () => {
    it('should build key from chain and address with native normalization', () => {
      const key = CacheKeyBuilder.tokenProject({
        chain: Chain.Ethereum,
        address: undefined,
      })
      expect(key).toBe('TokenProject:ETHEREUM:')
    })

    it('should parse projectId form CHAIN:ADDRESS', () => {
      const key = CacheKeyBuilder.tokenProject({
        projectId: `${Chain.Ethereum}:${USDC_MAINNET}`,
      })
      expect(key).toBe(`TokenProject:ETHEREUM:${USDC_MAINNET.toLowerCase()}`)
    })

    it('should throw when neither projectId nor chain is provided', () => {
      expect(() =>
        CacheKeyBuilder.tokenProject({} as { projectId?: string; chain?: Chain }),
      ).toThrow(/tokenProject requires either projectId or chain/)
    })
  })

  describe('tokens and tokenProjects', () => {
    it('should sort contracts for tokens key', () => {
      const key = CacheKeyBuilder.tokens({
        contracts: [
          { chain: Chain.Polygon, address: '0xaaa' },
          { chain: Chain.Ethereum, address: USDC_MAINNET },
        ],
      })
      expect(key).toBe(
        `tokens:contracts:${Chain.Ethereum}:${USDC_MAINNET.toLowerCase()}|${Chain.Polygon}:0xaaa`,
      )
    })

    it('should sort contracts for tokenProjects key', () => {
      const key = CacheKeyBuilder.tokenProjects({
        contracts: [
          { chain: Chain.Polygon, address: '0xbbb' },
          { chain: Chain.Ethereum, address: '0xccc' },
        ],
      })
      expect(key).toBe(`tokenProjects:contracts:${Chain.Ethereum}:0xccc|${Chain.Polygon}:0xbbb`)
    })
  })

  describe('exploreStats and protocolStats', () => {
    it('should return plain exploreStats key when no config params are set', () => {
      expect(CacheKeyBuilder.exploreStats({ chainId: '1' })).toBe('exploreStats:1')
      expect(CacheKeyBuilder.exploreStats({ chainId: '1', defaultPoolLimit: undefined })).toBe(
        'exploreStats:1',
      )
    })

    it('should append stable config hash when config params are present', () => {
      const a = CacheKeyBuilder.exploreStats({
        chainId: 'ALL_NETWORKS',
        defaultPoolLimit: 20,
        filterSpamTokens: true,
      })
      const b = CacheKeyBuilder.exploreStats({
        chainId: 'ALL_NETWORKS',
        defaultPoolLimit: 20,
        filterSpamTokens: true,
      })
      expect(a).toMatch(/^exploreStats:ALL_NETWORKS:[0-9a-f]{8}$/)
      expect(a).toBe(b)
    })

    it('should build protocolStats and tokenRankings keys', () => {
      expect(CacheKeyBuilder.protocolStats({ chainId: '8453' })).toBe('protocolStats:8453')
      expect(CacheKeyBuilder.tokenRankings({ chainId: '1' })).toBe('tokenRankings:1:100')
      expect(CacheKeyBuilder.tokenRankings({ chainId: '1', limit: 50 })).toBe('tokenRankings:1:50')
    })
  })

  describe('searchTokens', () => {
    it('should normalize query and sort chain ids', () => {
      const key = CacheKeyBuilder.searchTokens({
        searchQuery: '  ETH ',
        chainIds: [137, 1, 10],
        page: 2,
        size: 25,
        tokenSearchV2Enabled: true,
      } as Parameters<typeof CacheKeyBuilder.searchTokens>[0])
      expect(key).toBe(`${CacheKeyTypeEnum.SEARCH_TOKENS}:eth:1,10,137:2:25:v2:true:nativeV1`)
    })
  })

  describe('getPair, getPool, getRewards, getPosition, listPositions, listPools', () => {
    it('should build getPair from pairAddress', () => {
      expect(
        CacheKeyBuilder.getPair({
          chainId: 1,
          pairAddress: '0xAbCdEf0123456789abcdef0123456789abcdef01',
        }),
      ).toBe(`${CacheKeyTypeEnum.GET_PAIR}:1:0xabcdef0123456789abcdef0123456789abcdef01`)
    })

    it('should sort token addresses for getPair', () => {
      const t0 = '0x1111111111111111111111111111111111111111'
      const t1 = '0x2222222222222222222222222222222222222222'
      const key = CacheKeyBuilder.getPair({ chainId: 1, token0Address: t1, token1Address: t0 })
      expect(key).toBe(`${CacheKeyTypeEnum.GET_PAIR}:1:${t0}:${t1}`)
    })

    it('should throw when getPair has insufficient params', () => {
      expect(() => CacheKeyBuilder.getPair({ chainId: 1 })).toThrow(/Either pairAddress or both/)
    })

    it('should build getPool key', () => {
      expect(
        CacheKeyBuilder.getPool({
          chainId: 1,
          poolId: '  0xABC  ',
          protocolVersion: 3,
        }),
      ).toBe('getPool:1:0xabc:3')
    })

    it('should build getRewards with sorted chain ids and reload flag', () => {
      expect(
        CacheKeyBuilder.getRewards({
          walletAddress: '0xABCDef0123456789abcdef0123456789abcdef01',
          chainIds: [42161, 1],
          reload: false,
        }),
      ).toBe(`${CacheKeyTypeEnum.GET_REWARDS}:0xabcdef0123456789abcdef0123456789abcdef01:1,42161:0`)
      expect(
        CacheKeyBuilder.getRewards({
          walletAddress: '0xa',
          chainIds: [1],
          reload: true,
        }),
      ).toBe(`${CacheKeyTypeEnum.GET_REWARDS}:0xa:1:1`)
    })

    it('should build getPosition for tokenId or pairAddress', () => {
      expect(
        CacheKeyBuilder.getPosition({
          owner: '0xOwner',
          chainId: 1,
          protocolVersion: 'V3',
          tokenId: '42',
        }),
      ).toBe('position:0xowner:1:V3:tokenId:42')
      expect(
        CacheKeyBuilder.getPosition({
          owner: '0xOwner',
          chainId: 1,
          protocolVersion: 2,
          pairAddress: '0xPair',
        }),
      ).toBe('position:0xowner:1:2:pairAddress:0xpair')
    })

    it('should build listPositions key', () => {
      const key = CacheKeyBuilder.listPositions({
        owner: '0xAa',
        chainIds: [10, 1],
        protocolVersions: [3, 2],
        positionStatuses: [1],
        pageSize: 20,
        pageToken: 'next',
        includeHidden: true,
      })
      expect(key).toBe('position:0xaa:1,10:2,3:1:20:next:true')
    })

    it('should build listPools with defaults and sorted protocol versions', () => {
      const key = CacheKeyBuilder.listPools({
        chainIds: [1],
        protocolVersions: [4, 2],
        pageSize: 10,
      })
      expect(key).toBe(
        `${CacheKeyTypeEnum.LIST_POOLS}:all:all:1:2,4:10:first:fee:any:hooks:any:ts:any`,
      )
    })
  })

  describe('convert', () => {
    it('should return invalid marker when fromAmount is missing', () => {
      expect(
        CacheKeyBuilder.convert({
          fromAmount: undefined as unknown as QueryConvertArgs['fromAmount'],
          toCurrency: Currency.Usd,
        }),
      ).toBe('convert:invalid:no-fromAmount')
    })

    it('should build base convert key and attach chain for native ETH amount', () => {
      const key = CacheKeyBuilder.convert({
        fromAmount: { currency: Currency.Eth, value: 1 },
        toCurrency: Currency.Usd,
      })
      expect(key).toBe('convert:from:ETH:value:1:to:USD:chain:ethereum')
    })

    it('should append chain segment when fromAmount includes explicit chain without address', () => {
      const key = CacheKeyBuilder.convert({
        fromAmount: { currency: Currency.Eth, value: 1, chain: Chain.Ethereum },
        toCurrency: Currency.Usd,
      })
      expect(key).toBe('convert:from:ETH:value:1:to:USD:chain:ethereum')
    })

    it('should include address segment when fromAmount has ERC20 address on inferred ETH default chain', () => {
      const key = CacheKeyBuilder.convert({
        fromAmount: { currency: Currency.Eth, value: 1, address: USDC_MAINNET },
        toCurrency: Currency.Usd,
      })
      expect(key).toBe(
        `convert:from:ETH:value:1:to:USD:chain:ethereum:address:${USDC_MAINNET.toLowerCase()}`,
      )
    })
  })

  describe('query, mutation, subscription', () => {
    it('should dispatch query.field token and convert', () => {
      expect(
        CacheKeyBuilder.query({
          field: 'token',
          chain: Chain.Ethereum,
          address: USDC_MAINNET,
        }),
      ).toBe(CacheKeyBuilder.token({ chain: Chain.Ethereum, address: USDC_MAINNET }))
      expect(
        CacheKeyBuilder.query({
          field: 'convert',
          fromAmount: { currency: Currency.Eth, value: 2, chain: Chain.Polygon },
          toCurrency: Currency.Usd,
        }),
      ).toBe(
        CacheKeyBuilder.convert({
          fromAmount: { currency: Currency.Eth, value: 2, chain: Chain.Polygon },
          toCurrency: Currency.Usd,
        }),
      )
    })

    it('should dispatch query.field exploreStats', () => {
      const args = {
        chainId: '1',
        defaultPoolLimit: 10,
        filterSpamTokens: true,
      } as const
      expect(CacheKeyBuilder.query({ field: 'exploreStats', ...args })).toBe(
        CacheKeyBuilder.exploreStats({ ...args }),
      )
    })

    it('should dispatch topV3Pools and isV3SubgraphStale', () => {
      expect(
        CacheKeyBuilder.query({
          field: 'topV3Pools',
          chain: Chain.Ethereum,
          first: 5,
        }),
      ).toBe(CacheKeyBuilder.topV3Pools({ chain: Chain.Ethereum, first: 5 }))
      expect(CacheKeyBuilder.query({ field: 'isV3SubgraphStale', chain: Chain.Arbitrum })).toBe(
        'isV3SubgraphStale:ARBITRUM',
      )
    })

    it('should build mutation heartbeat and unsubscribe keys', () => {
      expect(
        CacheKeyBuilder.mutation({
          field: 'heartbeat',
          subscriptionId: 'sub-1',
          type: SubscriptionType.AssetActivity,
        }),
      ).toBe('MutationHeartbeat:sub-1:ASSET_ACTIVITY')
      expect(
        CacheKeyBuilder.mutation({
          field: 'unsubscribe',
          subscriptionId: 'sub-2',
          type: SubscriptionType.AssetActivity,
        }),
      ).toBe('MutationUnsubscribe:sub-2:ASSET_ACTIVITY')
    })

    it('should build subscription onAssetActivity key', () => {
      const key = CacheKeyBuilder.subscription({
        field: 'onAssetActivity',
        subscriptionId: 's1',
        addresses: ['0xBbb', '0xAaa'],
      })
      expect(key).toMatch(/^SubscriptionOnAssetActivity:s1:addresses:[0-9a-f]+$/)
    })
  })

  describe('historicalProtocolVolume and dailyProtocolTvl', () => {
    it('should stringify version and duration', () => {
      expect(
        CacheKeyBuilder.historicalProtocolVolume({
          chain: Chain.Base,
          version: ProtocolVersion.V3,
          duration: HistoryDuration.Day,
        }),
      ).toBe('historicalProtocolVolume:BASE:V3:DAY')
      expect(
        CacheKeyBuilder.dailyProtocolTvl({
          chain: Chain.Ethereum,
          version: ProtocolVersion.V4,
        }),
      ).toBe('dailyProtocolTvl:ETHEREUM:V4')
    })
  })

  describe('generic and generateCacheKey', () => {
    it('should sort object keys for generic cache key', () => {
      expect(CacheKeyBuilder.generic('myQuery', { b: 2, a: 1 })).toBe('myQuery:a:1|b:2')
    })

    it('should alias generateCacheKey to generic', () => {
      expect(generateCacheKey('x', { z: true })).toBe(CacheKeyBuilder.generic('x', { z: true }))
    })
  })

  describe('parse, validate, getLayer, isType, isLayer', () => {
    it('should parse Token key params', () => {
      const key = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: USDC_MAINNET })
      const parsed = CacheKeyBuilder.parse(key)
      expect(parsed.type).toBe(CacheKeyTypeEnum.TOKEN)
      expect(parsed.params).toEqual({
        chain: 'ETHEREUM',
        address: USDC_MAINNET.toLowerCase(),
      })
    })

    it('should parse trmScreen key', () => {
      const key = CacheKeyBuilder.trmScreen({ address: '0xAbC' })
      const parsed = CacheKeyBuilder.parse(key)
      expect(parsed.params).toEqual({ address: '0xabc' })
    })

    it('should validate keys', () => {
      expect(CacheKeyBuilder.validate('')).toEqual({
        valid: false,
        error: 'Cache key must be a non-empty string',
      })
      expect(CacheKeyBuilder.validate('a'.repeat(501))).toEqual({
        valid: false,
        error: 'Cache key is too long (max 500 characters)',
      })
      expect(CacheKeyBuilder.validate('bad key')).toEqual({
        valid: false,
        error: 'Cache key contains invalid characters',
      })
      expect(CacheKeyBuilder.validate('token:ETHEREUM:0xabc')).toEqual({ valid: true })
    })

    it('should delegate getLayer to CacheLayer helper', () => {
      expect(CacheKeyBuilder.getLayer('exploreStats:1')).toBe(CacheLayer.LAYER2)
      const tokenKey = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: '' })
      expect(CacheKeyBuilder.getLayer(tokenKey)).toBe(CacheLayer.Multi)
    })

    it('should implement isType with prefix rule', () => {
      const tokenKey = CacheKeyBuilder.token({ chain: Chain.Ethereum, address: USDC_MAINNET })
      expect(CacheKeyBuilder.isType(tokenKey, CacheKeyTypeEnum.TOKEN)).toBe(true)
      expect(CacheKeyBuilder.isType('other:1', CacheKeyTypeEnum.TOKEN)).toBe(false)
    })

    it('should implement isLayer', () => {
      expect(CacheKeyBuilder.isLayer('convert:from:ETH:value:1:to:USD', CacheLayer.LAYER2)).toBe(
        true,
      )
    })
  })

  describe('trmScreen, blockInfo, gasPrice, dns, dnsHealth, logoUri, image, imageContent', () => {
    it('should build trmScreen, blockInfo, gasPrice', () => {
      expect(CacheKeyBuilder.trmScreen({ address: '0xABC' })).toBe('trmScreen:0xabc')
      expect(CacheKeyBuilder.blockInfo(1)).toBe('blockInfo:1')
      expect(CacheKeyBuilder.gasPrice(42161)).toBe('gasPrice:42161')
    })

    it('should normalize dns hostname', () => {
      expect(CacheKeyBuilder.dns(' Example.COM ')).toBe(`${CacheKeyTypeEnum.DNS}:example.com`)
    })

    it('should throw for empty dns hostname', () => {
      expect(() => CacheKeyBuilder.dns('')).toThrow(/hostname is required/)
    })

    it('should normalize dnsHealth server', () => {
      expect(CacheKeyBuilder.dnsHealth(' 8.8.8.8 ')).toBe(`${CacheKeyTypeEnum.DNS_HEALTH}:8.8.8.8`)
    })

    it('should throw for empty dnsHealth server', () => {
      expect(() => CacheKeyBuilder.dnsHealth('')).toThrow(/server is required/)
    })

    it('should build logoUri and image keys', () => {
      const url = 'https://example.com/x y.png'
      expect(CacheKeyBuilder.logoUri({ url })).toBe(
        `${CacheKeyTypeEnum.LOGO_URI}:url:${encodeURIComponent(url)}`,
      )
      expect(CacheKeyBuilder.image({ originalUrl: url })).toBe(
        `${CacheKeyTypeEnum.IMAGE}:url:${encodeURIComponent(url)}`,
      )
      expect(CacheKeyBuilder.image({ originalUrl: '', id: 'img-1' })).toBe(
        `${CacheKeyTypeEnum.IMAGE}:id:img-1`,
      )
    })

    it('should throw image when both url and id missing', () => {
      expect(() => CacheKeyBuilder.image({ originalUrl: '' })).toThrow(
        /requires either originalUrl or id/,
      )
    })

    it('should build imageContent key', () => {
      const u = 'https://cdn.test/a.png'
      expect(CacheKeyBuilder.imageContent({ originalUrl: u })).toBe(
        `${CacheKeyTypeEnum.IMAGE_CONTENT}:url:${encodeURIComponent(u)}`,
      )
    })
  })

  describe('CacheKeys parity', () => {
    it('should delegate CacheKeys helpers to CacheKeyBuilder', () => {
      expect(CacheKeys.token).toBe(CacheKeyBuilder.token)
      expect(CacheKeys.query).toBe(CacheKeyBuilder.query)
      expect(CacheKeys.parse).toBe(CacheKeyBuilder.parse)
    })
  })
})
