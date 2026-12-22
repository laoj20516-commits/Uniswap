/**
 * Normalize local / merged portfolio token balance rows before GraphQL maps them to TokenBalance.
 * Aligns with currencyResolver + Token.standard: rows that are native-by-(chainId, address) must not
 * carry standard ERC20 with a missing address (breaks web currencyKeyFromGraphQL).
 *
 * 仅使用 token.address 或 token.id 中「含冒号」的后缀解析合约地址；不把无冒号的 id 当作地址，
 * 避免空解析时 isNativeByChainAndAddress(chainId, undefined) 把垃圾行误判为原生。
 *
 * PortfolioTokenBalance.token.address allows null (local boundary).
 * GraphQL Token parents use Maybe = string | undefined — normalize via finalizeGraphQLTokenParent.
 */

import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { PortfolioTokenBalance } from '../../types/dataSource.types.js'
import { GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import { getLogger } from '../../utils/logger.js'
import { finalizeGraphQLTokenParent } from '../services/graphqlNativeTokenDisplay.js'
import { getChainId, isNativeByChainAndAddress } from './currencyResolver.js'
import { toGraphQLTokenParentAddress } from './graphqlTokenParent.js'

function isGraphQLNullAddressToken(value: string): boolean {
  const trimmed = value.trim()
  return trimmed === '' || trimmed.toLowerCase() === 'null'
}

/** 仅从 token.address 或 `id` 的 `chain:rest` 后缀解析；无冒号 id 返回 undefined（与 Portfolio extractChainAndAddress 一致）。 */
function extractResolvedContractAddress(token: PortfolioTokenBalance['token']): string | undefined {
  const raw = token.address
  if (raw != null && typeof raw === 'string' && !isGraphQLNullAddressToken(raw)) {
    return token.chain === ChainEnum.Solana ? raw.trim() : raw.trim().toLowerCase()
  }
  const id = token.id
  if (!id || !id.includes(':')) {
    return undefined
  }
  const parts = id.split(':')
  if (parts.length < 2) {
    return undefined
  }
  const rest = parts.slice(1).join(':').trim()
  if (!rest || isGraphQLNullAddressToken(rest)) {
    return undefined
  }
  return token.chain === ChainEnum.Solana ? rest : rest.toLowerCase()
}

function portfolioTokenToGraphQLParent(
  chain: Chain,
  token: PortfolioTokenBalance['token'],
  standard: TokenStandard,
): ResolversParentTypes['Token'] {
  return finalizeGraphQLTokenParent(chain, {
    __typename: GraphQLTypename.Token,
    id: token.id,
    chain,
    address: toGraphQLTokenParentAddress(token.address),
    symbol: token.symbol ?? undefined,
    name: token.name ?? undefined,
    decimals: token.decimals,
    standard,
  })
}

function graphQLParentToPortfolioToken(
  token: PortfolioTokenBalance['token'],
  parent: ResolversParentTypes['Token'],
): PortfolioTokenBalance['token'] {
  return {
    ...token,
    id: parent.id,
    chain: parent.chain,
    address: parent.address ?? null,
    symbol: parent.symbol ?? token.symbol,
    name: parent.name ?? token.name,
    decimals: parent.decimals ?? token.decimals,
    standard: parent.standard ?? token.standard,
  }
}

/**
 * Drop rows missing required token identity; fix native rows to schema-consistent standard + address.
 */
export function normalizePortfolioTokenBalancesForGraphQL(
  tokenBalances: PortfolioTokenBalance[],
): PortfolioTokenBalance[] {
  const out: PortfolioTokenBalance[] = []
  for (const balance of tokenBalances) {
    if (!balance?.token?.chain || !balance.token.id) {
      getLogger().warn(
        'portfolioTokenBalanceNormalize',
        'dropping row missing token.chain or token.id',
        {
          balanceId: balance?.id,
          tokenId: balance?.token?.id,
          chain: balance?.token?.chain,
        },
      )
      continue
    }
    const chain = balance.token.chain
    const chainId = getChainId(chain)
    if (chainId == null) {
      continue
    }

    const token = balance.token
    const explicitNative =
      token.standard === TokenStandard.Native ||
      String(token.standard ?? '').toUpperCase() === 'NATIVE'
    const resolved = extractResolvedContractAddress(token)

    if (!explicitNative && (resolved == null || resolved === '')) {
      getLogger().warn(
        'portfolioTokenBalanceNormalize',
        'dropping non-native row without resolvable address',
        {
          balanceId: balance.id,
          tokenId: token.id,
          chain: token.chain,
          standard: token.standard,
        },
      )
      continue
    }

    const isNativeRow =
      explicitNative || isNativeByChainAndAddress(chainId, resolved === '' ? undefined : resolved)

    if (isNativeRow) {
      const normalizedParent = portfolioTokenToGraphQLParent(chain, token, TokenStandard.Native)
      out.push({
        ...balance,
        token: graphQLParentToPortfolioToken(token, normalizedParent),
      })
      continue
    }

    // ERC20 / 其他合约：必须有可解析地址
    if (resolved == null || resolved === '') {
      continue
    }

    const fieldEmpty =
      token.address == null || (typeof token.address === 'string' && token.address.trim() === '')
    if (fieldEmpty) {
      out.push({
        ...balance,
        token: {
          ...token,
          address: resolved,
        },
      })
    } else {
      out.push(balance)
    }
  }
  return out
}
