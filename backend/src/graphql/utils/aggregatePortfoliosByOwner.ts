/**
 * Upstream Data API returns one Portfolio per owner with multi-chain tokenBalances.
 * Web clients always read `portfolios[0]` (AuthenticatedHeader, useTokenBalances, …).
 * Local rows may be one shell per chain — merge before GraphQL response.
 */

import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type {
  LocalPortfolioDataSource,
  PortfolioTokenBalance,
} from '../../types/dataSource.types.js'
import { GraphQLTypename } from '../../types/graphql.js'
import { getChainId } from '../services/chainService.js'

function preferDisplayChain(rows: LocalPortfolioDataSource[]): { chain?: Chain; chainId?: number } {
  const ethereum = rows.find(
    (r) =>
      r.chain === ChainEnum.Ethereum ||
      r.chainId === 1 ||
      String(r.chain).toUpperCase() === 'ETHEREUM',
  )
  if (ethereum) {
    return { chain: ethereum.chain ?? ChainEnum.Ethereum, chainId: ethereum.chainId ?? 1 }
  }
  const first = rows[0]
  return { chain: first?.chain, chainId: first?.chainId }
}

function collectFallbackChainIds(rows: LocalPortfolioDataSource[], chainsHint?: Chain[]): number[] {
  const ids = new Set<number>()
  for (const row of rows) {
    if (typeof row.chainId === 'number' && Number.isFinite(row.chainId) && row.chainId > 0) {
      ids.add(row.chainId)
    } else if (row.chain) {
      const id = getChainId(row.chain)
      if (typeof id === 'number' && id > 0) {
        ids.add(id)
      }
    }
  }
  if (ids.size === 0 && chainsHint && chainsHint.length > 0) {
    for (const chain of chainsHint) {
      const id = getChainId(chain)
      if (typeof id === 'number' && id > 0) {
        ids.add(id)
      }
    }
  }
  return [...ids]
}

/**
 * Collapse per-chain portfolio shells into one Portfolio per ownerAddress (Data API parity).
 */
export function aggregatePortfoliosByOwner(
  portfolios: LocalPortfolioDataSource[],
  chainsHint?: Chain[],
): LocalPortfolioDataSource[] {
  if (!portfolios.length) {
    return []
  }

  const byOwner = new Map<string, LocalPortfolioDataSource[]>()
  for (const portfolio of portfolios) {
    const owner =
      typeof portfolio.ownerAddress === 'string' && portfolio.ownerAddress.trim() !== ''
        ? portfolio.ownerAddress.toLowerCase()
        : ''
    if (!owner) {
      continue
    }
    const list = byOwner.get(owner)
    if (list) {
      list.push(portfolio)
    } else {
      byOwner.set(owner, [portfolio])
    }
  }

  const aggregated: LocalPortfolioDataSource[] = []
  for (const [ownerAddress, rows] of byOwner) {
    const tokenBalances: PortfolioTokenBalance[] = []
    for (const row of rows) {
      if (Array.isArray(row.tokenBalances) && row.tokenBalances.length > 0) {
        tokenBalances.push(...row.tokenBalances)
      }
    }

    const allowFallback =
      tokenBalances.length === 0 && rows.some((r) => r.allowOnChainNativeBalanceFallback === true)
    const fallbackChainIds = allowFallback ? collectFallbackChainIds(rows, chainsHint) : undefined
    const { chain, chainId } = preferDisplayChain(rows)

    aggregated.push({
      id: `portfolio_${ownerAddress}`,
      ownerAddress,
      chain,
      chainId,
      tokenBalances,
      allowOnChainNativeBalanceFallback: allowFallback,
      ...(fallbackChainIds && fallbackChainIds.length > 0 ? { fallbackChainIds } : {}),
      __typename: GraphQLTypename.Portfolio as 'Portfolio',
    })
  }

  return aggregated
}
