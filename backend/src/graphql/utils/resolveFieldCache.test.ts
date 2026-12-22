/**
 * resolveFieldCache 关键路径单元测试
 * 覆盖：getResolvedFieldCacheKey、getCachedForResolvedField、hasResolvedFieldCacheKey，
 * 以及 builder 抛错时返回 null（错误由 logger 记录）。
 */

import { describe, expect, it, jest } from '@jest/globals'
import { Kind, type ArgumentNode, type FieldNode, type GraphQLResolveInfo } from 'graphql'
import { Chain } from '../../types/chain.js'
import { Currency } from '../../types/graphql.js'
import { createGraphQLObjectFieldResolveInfo } from '../test-utils/graphqlResolverTestHelpers.js'
import { CacheKeys } from './CacheKeyBuilder.js'
import type { CacheDataSourceLike } from './resolveFieldCache.js'
import {
  getCachedForResolvedField,
  getResolvedFieldCacheKey,
  hasResolvedFieldCacheKey,
  lookupCachedForResolvedField,
} from './resolveFieldCache.js'

function createGetCachedFn(
  impl: (key: string) => unknown = () => null,
): CacheDataSourceLike['getCached'] {
  return <T>(key: string): T | null => impl(key) as T | null
}

function createHasCachedFn(
  impl: (key: string) => boolean = () => false,
): NonNullable<CacheDataSourceLike['hasCached']> {
  return (key: string): boolean => impl(key)
}

function createGetCachedSpy(impl: (key: string) => unknown = () => null): {
  getCached: CacheDataSourceLike['getCached']
  spy: jest.Mock<(key: string) => unknown>
} {
  const spy = jest.fn(impl)
  return {
    getCached: createGetCachedFn((key) => spy(key)),
    spy,
  }
}

function createCacheDataSource(
  overrides: Partial<{
    chain: Chain
    getCached: CacheDataSourceLike['getCached']
    hasCached: NonNullable<CacheDataSourceLike['hasCached']>
  }> = {},
): CacheDataSourceLike {
  return {
    chain: overrides.chain ?? Chain.Ethereum,
    getCached: overrides.getCached ?? createGetCachedFn(),
    hasCached: overrides.hasCached ?? createHasCachedFn(),
    CacheKeys,
  }
}

/** Creates GraphQLResolveInfo for Token.market(currency: ETH|USD) so getResolvedFieldCacheKey builds key with currency */
function createTokenMarketInfo(currency: 'ETH' | 'USD'): GraphQLResolveInfo {
  const currencyArgument: ArgumentNode = {
    kind: Kind.ARGUMENT,
    name: { kind: Kind.NAME, value: 'currency' },
    value: { kind: Kind.ENUM, value: currency },
  }
  const marketField: FieldNode = {
    kind: Kind.FIELD,
    name: { kind: Kind.NAME, value: 'market' },
    arguments: [currencyArgument],
    selectionSet: { kind: Kind.SELECTION_SET, selections: [] },
  }
  return {
    ...createGraphQLObjectFieldResolveInfo({ parentTypeName: 'Token', fieldName: 'market' }),
    fieldNodes: [marketField],
  }
}

describe('resolveFieldCache', () => {
  describe('hasResolvedFieldCacheKey', () => {
    it('should return true when registry has entry for parentType.fieldName', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      expect(hasResolvedFieldCacheKey(info)).toBe(true)
    })

    it('should return false when field is not in registry', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'unknownField',
      })
      expect(hasResolvedFieldCacheKey(info)).toBe(false)
    })

    it('should return false when parent type is not in registry', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'UnknownType',
        fieldName: 'foo',
      })
      expect(hasResolvedFieldCacheKey(info)).toBe(false)
    })
  })

  describe('getResolvedFieldCacheKey', () => {
    it('should return null when no builder in registry (unknown type.field)', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'UnknownType',
        fieldName: 'foo',
      })
      const ds = createCacheDataSource()
      expect(getResolvedFieldCacheKey(info, ds, null)).toBeNull()
    })

    it('should return cache key for Query.token (uses ds.chain when args missing)', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      const ds = createCacheDataSource()
      const key = getResolvedFieldCacheKey(info, ds, null)
      expect(key).toBeDefined()
      expect(key).toContain('ETHEREUM')
    })

    it('should return null when builder throws (e.g. invalid chain); error is logged by logger', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      // Deliberately invalid chain to exercise builder error path
      const ds = createCacheDataSource({ chain: '' as Chain })
      const key = getResolvedFieldCacheKey(info, ds, null)
      expect(key).toBeNull()
    })

    it('should return null when cacheDataSource is null or undefined (no reading chain of undefined)', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      expect(getResolvedFieldCacheKey(info, null, null)).toBeNull()
      expect(getResolvedFieldCacheKey(info, undefined, null)).toBeNull()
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
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'UnknownType',
        fieldName: 'foo',
      })
      const { getCached, spy: getCachedSpy } = createGetCachedSpy()
      const ds = createCacheDataSource({ getCached })
      const result = getCachedForResolvedField(info, ds, null)
      expect(result).toBeNull()
      expect(getCachedSpy).not.toHaveBeenCalled()
    })

    it('should return null when cacheDataSource is null or undefined without calling getCached', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      expect(getCachedForResolvedField(info, null, null)).toBeNull()
      expect(getCachedForResolvedField(info, undefined, null)).toBeNull()
    })

    it('should return getCached result when key is present', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      const cached = { id: 'ETHEREUM:0x1234' }
      const { getCached } = createGetCachedSpy(() => cached)
      const hasCached = createHasCachedFn(() => true)
      const ds = createCacheDataSource({ getCached, hasCached })
      const result = getCachedForResolvedField<{ id: string }>(info, ds, null)
      expect(result).toBe(cached)
      expect(ds.getCached).toBeDefined()
    })
  })

  describe('lookupCachedForResolvedField', () => {
    it('should return miss when hasCached is false', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Token',
        fieldName: 'project',
      })
      const parent = {
        chain: Chain.Ethereum,
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        id: 'ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      }
      const { getCached, spy: getCachedSpy } = createGetCachedSpy()
      const hasCached = createHasCachedFn(() => false)
      const ds = createCacheDataSource({ getCached, hasCached })

      expect(lookupCachedForResolvedField(info, ds, parent)).toEqual({ status: 'miss' })
      expect(getCachedSpy).not.toHaveBeenCalled()
    })

    it('should return hit with null value for negative cache', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Token',
        fieldName: 'project',
      })
      const parent = {
        chain: Chain.Ethereum,
        address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
        id: 'ETHEREUM:0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
      }
      const { getCached } = createGetCachedSpy(() => null)
      const hasCached = createHasCachedFn(() => true)
      const ds = createCacheDataSource({ getCached, hasCached })

      expect(lookupCachedForResolvedField(info, ds, parent)).toEqual({ status: 'hit', value: null })
    })

    it('should treat getCached null as miss when hasCached is unavailable', () => {
      const info = createGraphQLObjectFieldResolveInfo({
        parentTypeName: 'Query',
        fieldName: 'token',
      })
      const getCached = createGetCachedFn(() => null)
      const ds: CacheDataSourceLike = {
        chain: Chain.Ethereum,
        getCached,
        CacheKeys,
      }

      expect(lookupCachedForResolvedField(info, ds, null)).toEqual({ status: 'miss' })
    })
  })
})
