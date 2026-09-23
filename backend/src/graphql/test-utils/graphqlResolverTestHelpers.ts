/**
 * Shared, typed helpers for GraphQL field resolver unit tests.
 * Prefer real graphql types (GraphQLSchema / GraphQLObjectType) over `as unknown` stubs.
 */

import {
  GraphQLObjectType,
  GraphQLSchema,
  GraphQLString,
  graphqlSync,
  type GraphQLResolveInfo,
} from 'graphql'
import { Chain } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { GraphQLTypename, SafetyLevel as SafetyLevelEnum } from '../../types/graphql.js'
import type { QueryTokenArgs } from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import {
  DEFAULT_EMPTY_UNIFIED_DATA_SOURCE,
  buildCacheDataSource,
  type GraphQLContext,
} from '../server.js'

/** Nested Token field resolvers ignore args; minimal valid QueryTokenArgs for type checking. */
export const EMPTY_QUERY_TOKEN_ARGS: QueryTokenArgs = {
  chain: Chain.Ethereum,
}

export interface InMemoryCacheBacking {
  store: Map<string, unknown>
  hasCached: (key: string) => boolean
  getCached: <T>(key: string) => T | null
  setCached: <T>(key: string, value: T) => void
}

export function createInMemoryCacheBacking(): InMemoryCacheBacking {
  const store = new Map<string, unknown>()
  return {
    store,
    hasCached: (key: string): boolean => store.has(key),
    getCached: <T>(key: string): T | null => {
      if (!store.has(key)) {
        return null
      }
      const value = store.get(key)
      return value as T
    },
    setCached: <T>(key: string, value: T): void => {
      store.set(key, value)
    },
  }
}

export type TestGraphQLContextOptions = {
  cacheBacking?: InMemoryCacheBacking
  logLevel?: GraphQLContext['logLevel']
  tokenIndex?: Map<string, LocalTokenDataSource>
  requestId?: string
}

export function createTestGraphQLContext(options: TestGraphQLContextOptions = {}): GraphQLContext {
  const cacheBacking = options.cacheBacking ?? createInMemoryCacheBacking()
  const baseCache = buildCacheDataSource(Chain.Ethereum)

  return {
    requestId: options.requestId ?? 'graphql-resolver-test',
    logLevel: options.logLevel ?? 'off',
    unifiedDataSourceStructure: DEFAULT_EMPTY_UNIFIED_DATA_SOURCE,
    tokenIndex: options.tokenIndex ?? new Map<string, LocalTokenDataSource>(),
    cacheDataSource: {
      ...baseCache,
      getCached: cacheBacking.getCached,
      setCached: cacheBacking.setCached,
      hasCached: cacheBacking.hasCached,
    },
  }
}

/**
 * Build a real GraphQLResolveInfo for field-level resolver tests (resolveFieldCache, Token.project, …).
 * Uses graphqlSync so the object matches the engine-produced GraphQLResolveInfo shape (no manual stubs).
 */
export function createGraphQLObjectFieldResolveInfo(params: {
  parentTypeName: string
  fieldName: string
}): GraphQLResolveInfo {
  let captured: GraphQLResolveInfo | undefined

  const returnObjectType = new GraphQLObjectType({
    name: `${params.parentTypeName}${params.fieldName}Return`,
    fields: {
      _placeholder: { type: GraphQLString },
    },
  })

  const parentType = new GraphQLObjectType({
    name: params.parentTypeName,
    fields: {
      [params.fieldName]: {
        type: returnObjectType,
        resolve(_parent, _args, _context, info) {
          captured = info
          return {}
        },
      },
    },
  })

  const queryType = new GraphQLObjectType({
    name: `${params.parentTypeName}${params.fieldName}QueryRoot`,
    fields: {
      root: {
        type: parentType,
        resolve: () => ({}),
      },
    },
  })

  const schema = new GraphQLSchema({ query: queryType })
  const result = graphqlSync({
    schema,
    source: `query { root { ${params.fieldName} { _placeholder } } }`,
  })

  if (result.errors?.length) {
    throw new Error(
      `createGraphQLObjectFieldResolveInfo failed: ${result.errors
        .map((e) => e.message)
        .join('; ')}`,
    )
  }
  if (!captured) {
    throw new Error(
      `createGraphQLObjectFieldResolveInfo: resolver for ${params.parentTypeName}.${params.fieldName} did not run`,
    )
  }

  return captured
}

export function tokenProjectParentFixture(params: {
  id: string
  name: string
  logoUrl: string
  logoId?: string
}): ResolversParentTypes['TokenProject'] {
  return {
    id: params.id,
    name: params.name,
    tokens: [],
    isSpam: false,
    safetyLevel: SafetyLevelEnum.Verified,
    logo: {
      id: params.logoId ?? `logo-${params.id}`,
      url: params.logoUrl,
      __typename: GraphQLTypename.Image,
    },
    __typename: GraphQLTypename.TokenProject,
  }
}

export function tokenParentMissingIdentityFixture(params?: {
  symbol?: string
}): ResolversParentTypes['Token'] {
  // Incomplete nested Token parents omit required chain/id at runtime; getTokenIdentity → undefined.
  // Assert at the fixture boundary only — do not invent `'' as Chain` or `as unknown`.
  return {
    __typename: GraphQLTypename.Token,
    symbol: params?.symbol ?? 'UNKNOWN',
  } as ResolversParentTypes['Token']
}

export function tokenParentFixture(
  params: Pick<ResolversParentTypes['Token'], 'id' | 'chain'> &
    Partial<
      Pick<
        ResolversParentTypes['Token'],
        'address' | 'symbol' | 'decimals' | 'standard' | 'project'
      >
    >,
): ResolversParentTypes['Token'] {
  return {
    __typename: GraphQLTypename.Token,
    id: params.id,
    chain: params.chain,
    address: params.address,
    symbol: params.symbol,
    decimals: params.decimals,
    standard: params.standard,
    project: params.project,
  }
}
