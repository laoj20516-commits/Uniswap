/**
 * GraphQL Token parent construction aligned with upstream Maybe = T | undefined.
 * Boundary inputs may carry null; normalize here before assigning ResolversParentTypes['Token'].
 */

import type { Chain } from '../../types/chain.js'
import type { LocalTokenDataSource } from '../../types/dataSource.types.js'
import { GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getTokenIdentity } from '../resolvers/Token_implements_IContract_Resolver.js'
import { finalizeGraphQLTokenParent } from '../services/graphqlNativeTokenDisplay.js'
import { toGraphQLMaybeString, toGraphQLTokenParentAddress } from './graphqlMaybe.js'
import { UNKNOWN_TOKEN_SYMBOL } from './validation.js'

export { toGraphQLMaybeString, toGraphQLTokenParentAddress } from './graphqlMaybe.js'

export type GraphQLTokenParentWithLocal = ResolversParentTypes['Token'] & {
  _localData?: LocalTokenDataSource
}

function parseOptionalDecimals(decimals: unknown): number | undefined {
  if (decimals == null) {
    return undefined
  }
  if (typeof decimals === 'number' && !Number.isNaN(decimals)) {
    return decimals
  }
  const parsed = parseInt(String(decimals), 10)
  return Number.isNaN(parsed) ? undefined : parsed
}

/** Attach `_localData` without inventing GraphQL parent fields via `as unknown`. */
export function attachLocalDataToGraphQLToken(
  token: ResolversParentTypes['Token'],
  local: LocalTokenDataSource | null | undefined,
): GraphQLTokenParentWithLocal {
  if (!local) {
    return token
  }
  return { ...token, _localData: local }
}

/**
 * LocalTokenDataSource → GraphQL Token parent (Maybe address, finalize natives).
 * Primary choke for QueryResolver / tokensService local fallbacks.
 */
export function localTokenToGraphQLParent(
  local: LocalTokenDataSource,
  chain: Chain,
  options?: {
    lookupAddress?: string | null
    attachLocalData?: boolean
    defaultDecimals?: number
  },
): GraphQLTokenParentWithLocal | null {
  const resolvedChain = (local.chain ?? chain) as Chain
  const identity = getTokenIdentity({
    id: local.id,
    chain: resolvedChain,
    address: local.address,
  })
  if (!identity && !resolvedChain) {
    return null
  }
  const effectiveChain = identity?.chain ?? resolvedChain
  const address =
    toGraphQLTokenParentAddress(
      identity?.address && identity.address !== '' ? identity.address : local.address,
    ) ?? toGraphQLTokenParentAddress(options?.lookupAddress)

  const id =
    local.id && local.id.includes(':')
      ? local.id
      : address
      ? `${effectiveChain}:${address}`
      : `${effectiveChain}:`

  const parent: GraphQLTokenParentWithLocal = {
    __typename: GraphQLTypename.Token,
    id,
    chain: effectiveChain,
    address,
    symbol: toGraphQLMaybeString(local.symbol),
    name: toGraphQLMaybeString(local.name),
    decimals: parseOptionalDecimals(local.decimals) ?? options?.defaultDecimals ?? 18,
    standard:
      local.standard === TokenStandard.Native
        ? TokenStandard.Native
        : local.standard === TokenStandard.Erc20
        ? TokenStandard.Erc20
        : undefined,
  }

  const attach = options?.attachLocalData !== false
  if (attach) {
    parent._localData = local
  }

  const finalized = finalizeGraphQLTokenParent(effectiveChain, parent)
  return attach ? { ...finalized, _localData: local } : finalized
}

/**
 * Nested pool/pair token0|token1 parents.
 * Never set `address` to the full `chain:address` id string; derive via getTokenIdentity.
 */
export function buildNestedPoolTokenParent(params: {
  tokenId: string
  chain: Chain
  symbol?: string | null
  name?: string | null
  decimals?: unknown
  localData?: LocalTokenDataSource
}): GraphQLTokenParentWithLocal | null {
  const tokenId = params.tokenId.trim()
  if (!tokenId) {
    return null
  }

  const identity = getTokenIdentity({
    id: tokenId,
    chain: params.chain,
    address: undefined,
  })
  if (!identity) {
    return null
  }

  const symbol =
    params.symbol != null && typeof params.symbol === 'string' && params.symbol.trim() !== ''
      ? params.symbol.trim()
      : UNKNOWN_TOKEN_SYMBOL
  const name =
    params.name != null && typeof params.name === 'string' && params.name.trim() !== ''
      ? params.name.trim()
      : 'Unknown Token'

  const id = tokenId.includes(':') ? tokenId : `${identity.chain}:${tokenId}`
  const address = toGraphQLTokenParentAddress(
    identity.address !== '' ? identity.address : undefined,
  )

  const parent: GraphQLTokenParentWithLocal = {
    __typename: GraphQLTypename.Token,
    id,
    chain: identity.chain,
    address,
    symbol,
    name,
    decimals: parseOptionalDecimals(params.decimals),
  }
  if (params.localData) {
    parent._localData = params.localData
  }

  const finalized = finalizeGraphQLTokenParent(identity.chain, parent)
  if (params.localData) {
    return { ...finalized, _localData: params.localData }
  }
  return finalized
}
