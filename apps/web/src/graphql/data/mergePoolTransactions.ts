import {
  PoolTxFragment,
  ProtocolVersion,
} from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

const PROTOCOL_RANK: Record<ProtocolVersion, number> = {
  [ProtocolVersion.V2]: 2,
  [ProtocolVersion.V3]: 3,
  [ProtocolVersion.V4]: 4,
}

/** Stable identity for merged explore / token transaction lists (matches on-chain swap identity). */
export function poolTransactionDedupeKey(
  tx: Pick<PoolTxFragment, 'id' | 'hash' | 'chain' | 'timestamp'>,
): string {
  if (tx.id) {
    return tx.id.toLowerCase()
  }
  const hash = tx.hash?.toLowerCase()
  if (hash) {
    return `${tx.chain}:${hash}`
  }
  return `${tx.chain}:${tx.timestamp}:${hash ?? 'unknown'}`
}

/**
 * When v2/v3/v4 lists are merged, the same on-chain swap must appear once.
 * Prefer the highest protocolVersion when duplicates disagree (V4 > V3 > V2).
 */
export function dedupePoolTransactions<T extends PoolTxFragment>(transactions: T[]): T[] {
  const byKey = new Map<string, T>()

  for (const tx of transactions) {
    const key = poolTransactionDedupeKey(tx)
    const existing = byKey.get(key)
    if (!existing) {
      byKey.set(key, tx)
      continue
    }

    const existingRank = PROTOCOL_RANK[existing.protocolVersion] ?? 0
    const nextRank = PROTOCOL_RANK[tx.protocolVersion] ?? 0
    if (nextRank > existingRank) {
      byKey.set(key, tx)
    }
  }

  return Array.from(byKey.values())
}
