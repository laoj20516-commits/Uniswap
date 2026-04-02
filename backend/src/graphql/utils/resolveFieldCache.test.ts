/**
 * resolveFieldCache 关键路径单元测试
 * 覆盖：getResolvedFieldCacheKey、getCachedForResolvedField、hasResolvedFieldCacheKey，
 * 以及 builder 抛错时返回 null（错误由 logger 记录）。
 * 不 mock 依赖，使用最小 info 与真实 extractFieldArguments（无文档时 args 为 null，builder 用 ds.chain）。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

import { describe, expect, it, jest } from '@jest/globals'
import type { GraphQLResolveInfo } from 'graphql'
import { Chain } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import type { CacheDataSourceLike } from './resolveFieldCache.js'
import {
  getResolvedFieldCacheKey,
  getCachedForResolvedField,
  hasResolvedFieldCacheKey,
} from './resolveFieldCache.js'

function createMinimalInfo(parentTypeName: string, fieldName: string): GraphQLResolveInfo {
  return {
    parentType: { name: parentTypeName },
    fieldName,
    fieldNodes: [],
    returnType: {} as any,
    schema: {} as any,
    fragments: {},
    rootValue: {},
    operation: {} as any,
    variableValues: {},
    path: { key: fieldName, prev: undefined, typename: parentTypeName },
    cacheControl: {} as any,
  } as unknown as GraphQLResolveInfo
}

function createCacheDataSource(
  overrides: Partial<{ chain: Chain; getCached: CacheDataSourceLike['getCached'] }> = {},
): CacheDataSourceLike {
  return {
    chain: Chain.Ethereum,
    getCached: jest.fn() as CacheDataSourceLike['getCached'],
    CacheKeys,
    ...overrides,
  }
}

/** Creates minimal info for Token.market(currency: ETH|USD) so getResolvedFieldCacheKey builds key with currency */
function createTokenMarketInfo(currency: 'ETH' | 'USD'): GraphQLResolveInfo {
  return {
    ...createMinimalInfo('Token', 'market'),
    parentType: { name: 'Token' },
    fieldName: 'market',
    fieldNodes: [
      {
        kind: 'Field',
        name: { value: 'market' },
        arguments: [
          {
            kind: 'Argument',
            name: { value: 'currency' },
            value: { kind: 'EnumValue', value: currency },
          },
        ],
        selectionSet: { kind: 'SelectionSet', selections: [] },
      },
    ] as any,
  } as unknown as GraphQLResolveInfo
}

describe('resolveFieldCache', () => {
  describe('hasResolvedFieldCacheKey', () => {
    it('should return true when registry has entry for parentType.fieldName', () => {
      const info = createMinimalInfo('Query', 'token')
      expect(hasResolvedFieldCacheKey(info)).toBe(true)
    })

    it('should return false when field is not in registry', () => {
      const info = createMinimalInfo('Query', 'unknownField')
      expect(hasResolvedFieldCacheKey(info)).toBe(false)
    })

    it('should return false when parent type is not in registry', () => {
      const info = createMinimalInfo('UnknownType', 'foo')
      expect(hasResolvedFieldCacheKey(info)).toBe(false)
    })
  })

  describe('getResolvedFieldCacheKey', () => {
    it('should return null when no builder in registry (unknown type.field)', () => {
      const info = createMinimalInfo('UnknownType', 'foo')
      const ds = createCacheDataSource()
      expect(getResolvedFieldCacheKey(info, ds, null)).toBeNull()
    })

    it('should return cache key for Query.token (uses ds.chain when args missing)', () => {
      const info = createMinimalInfo('Query', 'token')
      const ds = createCacheDataSource()
      const key = getResolvedFieldCacheKey(info, ds, null)
      expect(key).toBeDefined()
      expect(key).toContain('ETHEREUM') // Chain.Ethereum = 'ETHEREUM'
    })

    it('should return null when builder throws (e.g. invalid chain); error is logged by logger', () => {
      const info = createMinimalInfo('Query', 'token')
      const ds = createCacheDataSource({ chain: '' as Chain })
      const key = getResolvedFieldCacheKey(info, ds, null)
      expect(key).toBeNull()
    })

    it('should return null when cacheDataSource is null or undefined (no reading chain of undefined)', () => {
      const info = createMinimalInfo('Query', 'token')
      expect(getResolvedFieldCacheKey(info, null as any, null)).toBeNull()
      expect(getResolvedFieldCacheKey(info, undefined as any, null)).toBeNull()
    })

    it('Token.market(currency: ETH) cache key matches CacheKeys.tokenMarket and log format (:currency:ETH)', () => {
      const chain = Chain.Ethereum
      const address = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
      const parent = { chain, address, id: `${chain}:${address}` }
      const ds = createCacheDataSource()
      const keyFromBuilder = CacheKeys.tokenMarket({ chain, address, currency: Currency.Eth })
      expect(keyFromBuilder).toContain('TokenMarket:layer3:')
      expect(keyFromBuilder).toContain(':currency:ETH')
      expect(keyFromBuilder.includes(':currency:USD')).toBe(false)

      const info = createTokenMarketInfo('ETH')
      const keyFromResolveField = getResolvedFieldCacheKey(info, ds, parent)
      expect(keyFromResolveField).toBe(keyFromBuilder)
      expect(keyFromResolveField).toContain(':currency:ETH')
    })

    it('Token.market(currency: USD or omitted) cache key contains :currency:USD', () => {
      const chain = Chain.Ethereum
      const address = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
      const parent = { chain, address, id: `${chain}:${address}` }
      const ds = createCacheDataSource()
      const keyFromBuilder = CacheKeys.tokenMarket({ chain, address, currency: Currency.Usd })
      expect(keyFromBuilder).toContain(':currency:USD')

      const infoUsd = createTokenMarketInfo('USD')
      const keyUsd = getResolvedFieldCacheKey(infoUsd, ds, parent)
      expect(keyUsd).toBe(keyFromBuilder)
    })
  })

  describe('getCachedForResolvedField', () => {
    it('should return null when getResolvedFieldCacheKey returns null', () => {
      const info = createMinimalInfo('UnknownType', 'foo')
      const ds = createCacheDataSource()
      const result = getCachedForResolvedField(info, ds, null)
      expect(result).toBeNull()
      expect(ds.getCached).not.toHaveBeenCalled()
    })

    it('should return null when cacheDataSource is null or undefined without calling getCached', () => {
      const info = createMinimalInfo('Query', 'token')
      expect(getCachedForResolvedField(info, null as any, null)).toBeNull()
      expect(getCachedForResolvedField(info, undefined as any, null)).toBeNull()
    })

    it('should return getCached result when key is present', () => {
      const info = createMinimalInfo('Query', 'token')
      const ds = createCacheDataSource()
      const cached = { id: 'ETHEREUM:0x1234' }
      ;(ds.getCached as any).mockReturnValue(cached)
      const result = getCachedForResolvedField<{ id: string }>(info, ds, null)
      expect(result).toBe(cached)
      expect(ds.getCached).toHaveBeenCalled()
    })
  })
})
