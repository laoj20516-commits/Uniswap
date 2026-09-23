/**
 * 根据 GraphQLResolveInfo（info）与 cacheDataSource 自动生成缓存键并从缓存读取。
 * 与 CacheKeyBuilder（严格按 schema / graphql.queries 定义）和 context.cacheDataSource 对接，
 * 使查询处理器与字段解析器可按「当前解析的字段」精准获取属于自己的缓存数据。
 *
 * - Registry 由配置数组自动生成，key 为 `${parentType}.${fieldName}`，无硬编码。
 * - 模块加载时校验：Query 条目与 CacheKeyBuilder.SUPPORTED_QUERY_FIELD_KEYS 一一对应，缺项则抛错。
 */

import type { GraphQLResolveInfo } from 'graphql'
import type { Chain } from '../../types/chain.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import { Currency, GraphQLTypename, TokenSortableField } from '../../types/graphql.js'
import type {
  DeferDirectiveArgs,
  MutationAssetActivityArgs,
  MutationHeartbeatArgs,
  MutationUnsubscribeArgs,
  QueryConvertArgs,
  QueryDailyProtocolTvlArgs,
  QueryHistoricalProtocolVolumeArgs,
  QueryIsV3SubgraphStaleArgs,
  QueryNftActivityArgs,
  QueryNftAssetsArgs,
  QueryNftBalancesArgs,
  QueryNftCollectionBalancesArgs,
  QueryNftCollectionsArgs,
  QueryNftRouteArgs,
  QueryPortfoliosArgs,
  QuerySearchTokensArgs,
  QueryTokenArgs,
  QueryTokenProjectsArgs,
  QueryTokensArgs,
  QueryTopCollectionsArgs,
  QueryTopTokensArgs,
  QueryTopV2PairsArgs,
  QueryTopV3PoolsArgs,
  QueryTopV4PoolsArgs,
  QueryTransactionNotificationArgs,
  QueryV2PairArgs,
  QueryV2TransactionsArgs,
  QueryV3PoolArgs,
  QueryV3PoolsForTokenPairArgs,
  QueryV3TransactionsArgs,
  QueryV4PoolArgs,
  QueryV4PoolsForTokenPairArgs,
  QueryV4TransactionsArgs,
  Subscription,
  SubscriptionObject,
  SubscriptionOnAssetActivityArgs,
  SubscriptionResolveFn,
  SubscriptionSubscribeFn,
  SubscriptionSubscriberObject,
  TokenMarketArgs,
  TokenProjectMarketsArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import {
  CacheKeys,
  type ExploreStatsCacheKeyParams,
  SUPPORTED_QUERY_FIELD_KEYS,
  SUPPORTED_SUBSCRIPTION_FIELD_KEYS,
} from './CacheKeyBuilder.js'
import { extractFieldArguments, type ResolvedFieldArgs } from './extractFieldsFromInfo.js'
import { resolveGraphqlChainFromTokenFields } from './validation.js'

/**
 * Subscription 缓存键与 graphql.queries 类型一一对应（均自 graphql.queries 导入）：
 * | 类型 | 用途 |
 * |------|------|
 * | Subscription | 根类型 |
 * | SubscriptionOnAssetActivityArgs | onAssetActivity 字段 args |
 * | SubscriptionSubscribeFn | subscribe 函数签名 |
 * | SubscriptionResolveFn | resolve 函数签名 |
 * | SubscriptionObject | Subscription resolver 对象 |
 * | SubscriptionSubscriberObject | subscriber 对象 |
 * | DeferDirectiveArgs | @defer 指令参数 |
 */
export type ResolvedFieldCacheSubscriptionTypeMap = {
  Subscription: Subscription
  SubscriptionOnAssetActivityArgs: SubscriptionOnAssetActivityArgs
  SubscriptionSubscribeFn: SubscriptionSubscribeFn<
    unknown,
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
  SubscriptionResolveFn: SubscriptionResolveFn<
    unknown,
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
  SubscriptionObject: SubscriptionObject<
    unknown,
    'onAssetActivity',
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
  SubscriptionSubscriberObject: SubscriptionSubscriberObject<
    unknown,
    'onAssetActivity',
    unknown,
    unknown,
    SubscriptionOnAssetActivityArgs
  >
  DeferDirectiveArgs: DeferDirectiveArgs
}

/** 与 GraphQLContext.cacheDataSource 兼容的最小接口，避免循环依赖 */
export interface CacheDataSourceLike {
  chain: Chain
  getCached: <T>(key: string) => T | null
  /** 区分 cache miss 与负缓存 null（getCached 对两者均返回 null） */
  hasCached?: (key: string) => boolean
  CacheKeys: typeof CacheKeys
}

/** 字段级缓存查找结果：miss 表示键不存在；hit 时 value 可为负缓存 null */
export type ResolvedFieldCacheLookup<T> = { status: 'miss' } | { status: 'hit'; value: T | null }

/** resolveFieldCache 涉及的父类型：包含 schema 中所有可作为字段父对象的类型 */
export type ResolvedFieldParent =
  | ResolversParentTypes[keyof ResolversParentTypes]
  | null
  | undefined

type KeyBuilder = (
  cacheDataSource: CacheDataSourceLike,
  parent: ResolvedFieldParent,
  args: ResolvedFieldArgs,
) => string | null

/** 单条配置：父类型 + 字段名 + 缓存键构建函数（与 CacheKeyBuilder / graphql.queries 类型对应） */
interface ResolvedFieldCacheKeyEntry {
  parentType: GraphQLTypename
  fieldName: string
  getCacheKey: KeyBuilder
}

/**
 * 从 Token/TokenProject parent 提取 chain + address（供 feeData、protectionInfo 等复用）。
 * parent 可为 ResolversParentTypes['Token']，id 格式为 "chain:address" 或含 chain/address 字段。
 */
function getChainAddressFromTokenParent(
  ds: CacheDataSourceLike | null | undefined,
  parent: ResolvedFieldParent,
): { chain: Chain; address: string } | null {
  if (!ds) {
    return null
  }
  const p = parent as
    | { chain?: Chain | string | number; address?: string; id?: string; chainId?: unknown }
    | null
    | undefined
  if (!p) {
    return null
  }
  // Cache keys / getChainId require GraphQL Chain enum — coerce chainId-in-chain at this boundary.
  const chain = resolveGraphqlChainFromTokenFields(p.chain ?? ds.chain, p.chainId)
  const address = p.address ?? (p.id?.includes(':') ? p.id.split(':')[1] : undefined)
  if (!chain || !address) {
    return null
  }
  return { chain, address }
}

/**
 * 通用：需要 chain（可来自 args 或 ds）的 Query 字段缓存键构建。
 * required(a, chain) 为 false 时返回 null；build 内调用 ds.CacheKeys.xxx，类型由调用方保证。
 */
function queryWithChain<A extends { chain?: Chain }>(
  cast: (args: ResolvedFieldArgs) => A | undefined,
  required: (a: A, chain: Chain) => boolean,
  build: (ds: CacheDataSourceLike, a: A, chain: Chain) => string,
): KeyBuilder {
  return (ds, _parent, args) => {
    if (!ds) {
      return null
    }
    const a = cast(args)
    if (!a) {
      return null
    }
    const chain = (a.chain ?? ds.chain) as Chain
    if (!chain || !required(a, chain)) {
      return null
    }
    return build(ds, a, chain)
  }
}

/**
 * 通用：不依赖 chain 的 Query 字段缓存键构建（如 convert、searchTokens、portfolios、topCollections、nftBalances）。
 * required(a) 为 false 时返回 null；build 内调用 ds.CacheKeys.xxx，类型由调用方保证。
 */
function queryWithoutChain<A>(
  cast: (args: ResolvedFieldArgs) => A | undefined,
  required: (a: A) => boolean,
  build: (ds: CacheDataSourceLike, a: A) => string,
): KeyBuilder {
  return (ds, _parent, args) => {
    if (!ds) {
      return null
    }
    const a = cast(args)
    if (!a || !required(a)) {
      return null
    }
    return build(ds, a)
  }
}

/**
 * 配置表：与 CacheKeyBuilder / graphql.queries 一一对应，使用实际类型（Query*Args、ResolversParentTypes）。
 * 新增字段时只需在此增加一条配置，registry key 自动为 `${parentType}.${fieldName}`。
 */
const RESOLVED_FIELD_CACHE_KEY_ENTRIES: ResolvedFieldCacheKeyEntry[] = [
  // Query 根字段（chain-required 用 queryWithChain，无 chain 用 queryWithoutChain，其余保持独立）
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'token',
    getCacheKey: queryWithChain<QueryTokenArgs>(
      (args) => (args ?? {}) as QueryTokenArgs,
      () => true,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'token', chain, address: a?.address }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'tokens',
    getCacheKey: (ds, _parent, args) => {
      const a = args as QueryTokensArgs | undefined
      const contracts = a?.contracts as Array<{ chain: Chain; address?: string }> | undefined
      if (!contracts?.length) {
        return null
      }
      return ds.CacheKeys.query({ field: 'tokens', contracts: contracts as ContractInput[] })
    },
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'tokenProjects',
    getCacheKey: (ds, _parent, args) => {
      const a = args as QueryTokenProjectsArgs | undefined
      const contracts = a?.contracts as Array<{ chain: Chain; address?: string }> | undefined
      if (!contracts?.length) {
        return null
      }
      return ds.CacheKeys.query({ field: 'tokenProjects', contracts: contracts as ContractInput[] })
    },
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'topTokens',
    getCacheKey: queryWithChain<QueryTopTokensArgs>(
      (args) => args as QueryTopTokensArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'topTokens',
          chain,
          page: (a?.page as number) ?? 1,
          pageSize: (a?.pageSize as number) ?? 100,
          orderBy: (a?.orderBy as TokenSortableField) ?? TokenSortableField.Popularity,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'topV3Pools',
    getCacheKey: queryWithChain<QueryTopV3PoolsArgs>(
      (args) => args as QueryTopV3PoolsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'topV3Pools',
          chain,
          first: (a?.first as number) ?? 10,
          tvlCursor: a?.tvlCursor as number | undefined,
          tokenFilter: a?.tokenFilter as string | undefined,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'topV2Pairs',
    getCacheKey: queryWithChain<QueryTopV2PairsArgs>(
      (args) => args as QueryTopV2PairsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'topV2Pairs',
          chain,
          first: (a?.first as number) ?? 10,
          tvlCursor: a?.tvlCursor as number | undefined,
          tokenFilter: a?.tokenFilter as string | undefined,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'topV4Pools',
    getCacheKey: queryWithChain<QueryTopV4PoolsArgs>(
      (args) => args as QueryTopV4PoolsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'topV4Pools',
          chain,
          first: (a?.first as number) ?? 10,
          tvlCursor: a?.tvlCursor as number | undefined,
          tokenFilter: a?.tokenFilter as string | undefined,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v2Pair',
    getCacheKey: queryWithChain<QueryV2PairArgs>(
      (args) => args as QueryV2PairArgs | undefined,
      (a) => !!a?.address,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'v2Pair', chain, address: a!.address }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v3Pool',
    getCacheKey: queryWithChain<QueryV3PoolArgs>(
      (args) => args as QueryV3PoolArgs | undefined,
      (a) => !!a?.address,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'v3Pool', chain, address: a!.address }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v4Pool',
    getCacheKey: queryWithChain<QueryV4PoolArgs>(
      (args) => args as QueryV4PoolArgs | undefined,
      (a) => !!a?.poolId,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'v4Pool', chain, poolId: a!.poolId }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v2Transactions',
    getCacheKey: queryWithChain<QueryV2TransactionsArgs>(
      (args) => args as QueryV2TransactionsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'v2Transactions',
          chain,
          first: (a?.first as number) ?? 20,
          timestampCursor: a?.timestampCursor,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v3Transactions',
    getCacheKey: queryWithChain<QueryV3TransactionsArgs>(
      (args) => args as QueryV3TransactionsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'v3Transactions',
          chain,
          first: (a?.first as number) ?? 20,
          timestampCursor: a?.timestampCursor,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v4Transactions',
    getCacheKey: queryWithChain<QueryV4TransactionsArgs>(
      (args) => args as QueryV4TransactionsArgs | undefined,
      () => true,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'v4Transactions',
          chain,
          first: (a?.first as number) ?? 20,
          timestampCursor: a?.timestampCursor,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v3PoolsForTokenPair',
    getCacheKey: queryWithChain<QueryV3PoolsForTokenPairArgs>(
      (args) => args as QueryV3PoolsForTokenPairArgs | undefined,
      (a) => !!a?.token0 && !!a?.token1,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'v3PoolsForTokenPair',
          chain,
          token0: a!.token0,
          token1: a!.token1,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'v4PoolsForTokenPair',
    getCacheKey: queryWithChain<QueryV4PoolsForTokenPairArgs>(
      (args) => args as QueryV4PoolsForTokenPairArgs | undefined,
      (a) => !!a?.token0 && !!a?.token1,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'v4PoolsForTokenPair',
          chain,
          token0: a!.token0,
          token1: a!.token1,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'convert',
    getCacheKey: queryWithoutChain<QueryConvertArgs>(
      (args) => args as QueryConvertArgs | undefined,
      (a) => !!a?.fromAmount && !!a?.toCurrency,
      (ds, a) => ds.CacheKeys.query({ field: 'convert', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'searchTokens',
    getCacheKey: queryWithoutChain<QuerySearchTokensArgs>(
      (args) => args as QuerySearchTokensArgs | undefined,
      (a) => !!a?.searchQuery,
      (ds, a) => ds.CacheKeys.query({ field: 'searchTokens', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'portfolios',
    getCacheKey: queryWithoutChain<QueryPortfoliosArgs>(
      (args) => args as QueryPortfoliosArgs | undefined,
      (a) => !!a?.ownerAddresses?.length,
      (ds, a) => ds.CacheKeys.query({ field: 'portfolios', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'topCollections',
    getCacheKey: queryWithoutChain<QueryTopCollectionsArgs>(
      (args) => args as QueryTopCollectionsArgs | undefined,
      () => true,
      (ds, a) => ds.CacheKeys.query({ field: 'topCollections', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'isV3SubgraphStale',
    getCacheKey: queryWithChain<QueryIsV3SubgraphStaleArgs>(
      (args) => args as QueryIsV3SubgraphStaleArgs | undefined,
      () => true,
      (ds, _a, chain) => ds.CacheKeys.query({ field: 'isV3SubgraphStale', chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'historicalProtocolVolume',
    getCacheKey: queryWithChain<QueryHistoricalProtocolVolumeArgs>(
      (args) => args as QueryHistoricalProtocolVolumeArgs | undefined,
      (a) => !!a?.version && !!a?.duration,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'historicalProtocolVolume',
          chain,
          version: a!.version,
          duration: a!.duration,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'dailyProtocolTvl',
    getCacheKey: queryWithChain<QueryDailyProtocolTvlArgs>(
      (args) => args as QueryDailyProtocolTvlArgs | undefined,
      (a) => !!a?.version,
      (ds, a, chain) =>
        ds.CacheKeys.query({ field: 'dailyProtocolTvl', chain, version: a!.version }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'exploreStats',
    getCacheKey: queryWithoutChain<ExploreStatsCacheKeyParams>(
      (args) => args as ExploreStatsCacheKeyParams | undefined,
      (a) => !!a?.chainId,
      (ds, a) => ds.CacheKeys.query({ field: 'exploreStats', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftAssets',
    getCacheKey: queryWithChain<QueryNftAssetsArgs>(
      (args) => args as QueryNftAssetsArgs | undefined,
      (a) => !!a?.address,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'nftAssets', ...a, chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftCollections',
    getCacheKey: queryWithChain<QueryNftCollectionsArgs>(
      (args) => args as QueryNftCollectionsArgs | undefined,
      () => true,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'nftCollections', ...a, chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftBalances',
    getCacheKey: queryWithoutChain<QueryNftBalancesArgs>(
      (args) => args as QueryNftBalancesArgs | undefined,
      (a) => !!a?.ownerAddress,
      (ds, a) => ds.CacheKeys.query({ field: 'nftBalances', ...a }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftRoute',
    getCacheKey: queryWithChain<QueryNftRouteArgs>(
      (args) => args as QueryNftRouteArgs | undefined,
      (a) => !!a?.senderAddress,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'nftRoute', ...a, chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftActivity',
    getCacheKey: queryWithChain<QueryNftActivityArgs>(
      (args) => args as QueryNftActivityArgs | undefined,
      () => true,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'nftActivity', ...a, chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'nftCollectionBalances',
    getCacheKey: queryWithChain<QueryNftCollectionBalancesArgs>(
      (args) => args as QueryNftCollectionBalancesArgs | undefined,
      (a) => !!a?.ownerAddress,
      (ds, a, chain) => ds.CacheKeys.query({ field: 'nftCollectionBalances', ...a, chain }),
    ),
  },
  {
    parentType: GraphQLTypename.Query,
    fieldName: 'transactionNotification',
    getCacheKey: queryWithChain<QueryTransactionNotificationArgs>(
      (args) => args as QueryTransactionNotificationArgs | undefined,
      (a) => !!a?.address && !!a?.transactionHash,
      (ds, a, chain) =>
        ds.CacheKeys.query({
          field: 'transactionNotification',
          chain,
          address: a!.address,
          transactionHash: a!.transactionHash,
          isBridging: a?.isBridging,
        }),
    ),
  },
  // Token 字段（与 schema.ts type Token 一致：project, feeData, protectionInfo）
  {
    parentType: GraphQLTypename.Token,
    fieldName: 'project',
    getCacheKey: (ds, parent) => {
      const params = getChainAddressFromTokenParent(ds, parent)
      return params
        ? ds.CacheKeys.tokenProject({ chain: params.chain, address: params.address })
        : null
    },
  },
  {
    parentType: GraphQLTypename.Token,
    fieldName: 'feeData',
    getCacheKey: (ds, parent) => {
      const params = getChainAddressFromTokenParent(ds, parent)
      return params ? ds.CacheKeys.tokenFeeData(params) : null
    },
  },
  {
    parentType: GraphQLTypename.Token,
    fieldName: 'protectionInfo',
    getCacheKey: (ds, parent) => {
      const params = getChainAddressFromTokenParent(ds, parent)
      return params ? ds.CacheKeys.tokenProtectionInfo(params) : null
    },
  },
  {
    parentType: GraphQLTypename.Token,
    fieldName: 'market',
    getCacheKey: (ds, parent, args) => {
      const params = getChainAddressFromTokenParent(ds, parent)
      if (!params) {
        return null
      }
      const a = args as TokenMarketArgs | undefined
      const raw = a?.currency
      const currency =
        raw === Currency.Eth ||
        (typeof raw === 'object' &&
          raw != null &&
          'value' in raw &&
          (raw as { value: string }).value === 'ETH')
          ? Currency.Eth
          : Currency.Usd
      return ds.CacheKeys.tokenMarket({ chain: params.chain, address: params.address, currency })
    },
  },
  // TokenProject 字段（与 schema.ts type TokenProject 一致：tokens）
  {
    parentType: GraphQLTypename.TokenProject,
    fieldName: 'tokens',
    getCacheKey: (ds, parent) => {
      const p = parent as ResolversParentTypes['TokenProject'] | null | undefined
      const id = p?.id
      if (!id) {
        return null
      }
      return ds.CacheKeys.tokenProjectTokens({ projectId: id })
    },
  },
  {
    parentType: GraphQLTypename.TokenProject,
    fieldName: 'markets',
    getCacheKey: (ds, parent, args) => {
      const p = parent as ResolversParentTypes['TokenProject'] | null | undefined
      const projectId = p?.id
      if (!projectId) {
        return null
      }
      const a = args as TokenProjectMarketsArgs | undefined
      const raw = a?.currencies
      if (!Array.isArray(raw) || raw.length === 0) {
        return null
      }
      const currencies = raw
        .map((c) =>
          typeof c === 'string'
            ? c
            : c && typeof c === 'object' && 'value' in c
            ? (c as { value: string }).value
            : null,
        )
        .filter((c): c is Currency => c != null && Object.values(Currency).includes(c as Currency))
      if (currencies.length === 0) {
        return null
      }
      return ds.CacheKeys.tokenProjectMarkets({
        projectId,
        currencies: [...new Set(currencies)] as Currency[],
      })
    },
  },
  // Mutation 字段（与 schema.ts type Mutation 一致：assetActivity, heartbeat, unsubscribe）
  {
    parentType: GraphQLTypename.Mutation,
    fieldName: 'assetActivity',
    getCacheKey: (ds, _parent, args) => {
      const a = args as MutationAssetActivityArgs | undefined
      if (!a?.input) {
        return null
      }
      return ds.CacheKeys.mutation({ field: 'assetActivity', input: a.input })
    },
  },
  {
    parentType: GraphQLTypename.Mutation,
    fieldName: 'heartbeat',
    getCacheKey: queryWithoutChain<MutationHeartbeatArgs>(
      (args) => args as MutationHeartbeatArgs | undefined,
      (a) => !!a?.subscriptionId && !!a?.type,
      (ds, a) =>
        ds.CacheKeys.mutation({
          field: 'heartbeat',
          subscriptionId: a!.subscriptionId,
          type: a!.type,
        }),
    ),
  },
  {
    parentType: GraphQLTypename.Mutation,
    fieldName: 'unsubscribe',
    getCacheKey: queryWithoutChain<MutationUnsubscribeArgs>(
      (args) => args as MutationUnsubscribeArgs | undefined,
      (a) => !!a?.subscriptionId && !!a?.type,
      (ds, a) =>
        ds.CacheKeys.mutation({
          field: 'unsubscribe',
          subscriptionId: a!.subscriptionId,
          type: a!.type,
        }),
    ),
  },
  // Subscription 字段（与 Subscription, SubscriptionOnAssetActivityArgs, SubscriptionObject, SubscriptionResolveFn, SubscriptionSubscriberObject 一一对应）
  {
    parentType: GraphQLTypename.Subscription,
    fieldName: 'onAssetActivity',
    getCacheKey: queryWithoutChain<SubscriptionOnAssetActivityArgs>(
      (args) => args as SubscriptionOnAssetActivityArgs | undefined,
      (a) => !!a?.subscriptionId && !!a?.addresses?.length,
      (ds, a) =>
        ds.CacheKeys.subscription({
          field: 'onAssetActivity',
          subscriptionId: a!.subscriptionId,
          addresses: a!.addresses,
        }),
    ),
  },
]

/** (parentTypeName, fieldName) -> 缓存键构建函数，由配置表自动生成，无硬编码 key 字符串 */
const RESOLVED_FIELD_CACHE_KEY_REGISTRY: Record<string, KeyBuilder> = Object.fromEntries(
  RESOLVED_FIELD_CACHE_KEY_ENTRIES.map((e) => [`${e.parentType}.${e.fieldName}`, e.getCacheKey]),
)

/** 与 CacheKeyBuilder.QueryArgsByField 同步校验：确保每个 SupportedQueryField 均有 Query 条目 */
for (const fieldName of SUPPORTED_QUERY_FIELD_KEYS) {
  const key = `${GraphQLTypename.Query}.${fieldName}`
  if (!(key in RESOLVED_FIELD_CACHE_KEY_REGISTRY)) {
    throw new Error(
      `resolveFieldCache: missing entry for Query.${fieldName} (sync with CacheKeyBuilder.QueryArgsByField)`,
    )
  }
}

/** 与 CacheKeyBuilder.SubscriptionArgsByField 同步校验：确保每个 SupportedSubscriptionField 均有 Subscription 条目 */
for (const fieldName of SUPPORTED_SUBSCRIPTION_FIELD_KEYS) {
  const key = `${GraphQLTypename.Subscription}.${fieldName}`
  if (!(key in RESOLVED_FIELD_CACHE_KEY_REGISTRY)) {
    throw new Error(
      `resolveFieldCache: missing entry for Subscription.${fieldName} (sync with CacheKeyBuilder.SubscriptionArgsByField)`,
    )
  }
}

/**
 * 根据当前解析字段（info）与 cacheDataSource、parent 生成缓存键。
 * 与 CacheKeyBuilder 定义一致；无对应注册项时返回 null。
 * 仅当 registry 存在对应条目时才解析 fieldArgs（extractFieldArguments），避免无谓的文档遍历。
 */
export function getResolvedFieldCacheKey(
  info: GraphQLResolveInfo,
  cacheDataSource: CacheDataSourceLike | null | undefined,
  parent: ResolvedFieldParent,
): string | null {
  if (cacheDataSource == null) {
    return null
  }
  const parentTypeName = info.parentType?.name ?? ''
  const fieldName = info.fieldName ?? ''
  const key = `${parentTypeName}.${fieldName}`
  const builder = RESOLVED_FIELD_CACHE_KEY_REGISTRY[key]
  if (!builder) {
    return null
  }
  const fieldArgs = (extractFieldArguments(info, fieldName) ?? null) as ResolvedFieldArgs
  try {
    return builder(cacheDataSource, parent, fieldArgs)
  } catch (e) {
    getLogger().warn('resolveFieldCache: builder threw', {
      key,
      error: e instanceof Error ? e.message : String(e),
    })
    return null
  }
}

/**
 * 根据当前解析字段从 cacheDataSource 读取缓存。
 * 解析器可优先调用此方法，若返回非 null 则直接使用，否则再走原有逻辑（查服务、写缓存）。
 */
export function getCachedForResolvedField<T>(
  info: GraphQLResolveInfo,
  cacheDataSource: CacheDataSourceLike | null | undefined,
  parent: ResolvedFieldParent,
): T | null {
  const lookup = lookupCachedForResolvedField<T>(info, cacheDataSource, parent)
  return lookup.status === 'hit' ? lookup.value : null
}

/**
 * 区分 cache miss 与负缓存 null。
 * 有 hasCached 时用键存在性判断；否则 getCached 返回 null 视为 miss（与旧 getCachedForResolvedField 一致）。
 */
export function lookupCachedForResolvedField<T>(
  info: GraphQLResolveInfo,
  cacheDataSource: CacheDataSourceLike | null | undefined,
  parent: ResolvedFieldParent,
): ResolvedFieldCacheLookup<T> {
  if (cacheDataSource == null) {
    return { status: 'miss' }
  }
  const cacheKey = getResolvedFieldCacheKey(info, cacheDataSource, parent)
  if (!cacheKey) {
    return { status: 'miss' }
  }
  if (typeof cacheDataSource.hasCached === 'function') {
    if (!cacheDataSource.hasCached(cacheKey)) {
      return { status: 'miss' }
    }
    return { status: 'hit', value: cacheDataSource.getCached<T>(cacheKey) }
  }
  const value = cacheDataSource.getCached<T>(cacheKey)
  if (value === null) {
    return { status: 'miss' }
  }
  return { status: 'hit', value }
}

/**
 * 判断当前解析字段是否有注册的缓存键（可用于决定是否尝试读缓存）。
 * 仅读取 info.parentType.name 与 info.fieldName，不遍历文档，性能优于 getResolveFieldContext。
 */
export function hasResolvedFieldCacheKey(info: GraphQLResolveInfo): boolean {
  const parentTypeName = info.parentType?.name ?? ''
  const fieldName = info.fieldName ?? ''
  return `${parentTypeName}.${fieldName}` in RESOLVED_FIELD_CACHE_KEY_REGISTRY
}
