import type { LocalTransactionDataSource } from '../../types/dataSource.types.js'

export type LocalTransactionProtocolVersion = 'V2' | 'V3' | 'V4'

const PROTOCOL_VERSION_RANK: Record<LocalTransactionProtocolVersion, number> = {
  V2: 1,
  V3: 2,
  V4: 3,
}

/**
 * Normalize protocol version labels from local transaction JSON (unified + localTransactions).
 * Returns null when version cannot be determined — such rows must not appear in any v2/v3/v4 list.
 */
export function normalizeLocalTransactionProtocolVersion(
  tx: Pick<LocalTransactionDataSource, 'protocolVersion' | 'version' | 'protocol' | 'type'>,
): LocalTransactionProtocolVersion | null {
  for (const raw of [tx.protocolVersion, tx.version, tx.protocol]) {
    if (raw == null || raw === '') {
      continue
    }
    const normalized = normalizeProtocolVersionLabel(String(raw))
    if (normalized) {
      return normalized
    }
  }

  const type = String(tx.type ?? '').toUpperCase()
  if (type.includes('V4')) {
    return 'V4'
  }
  if (type.includes('V3')) {
    return 'V3'
  }
  if (type.includes('V2')) {
    return 'V2'
  }

  return null
}

function normalizeProtocolVersionLabel(raw: string): LocalTransactionProtocolVersion | null {
  const label = raw.trim().toUpperCase()
  if (label === 'V2' || label === '2' || label === 'UNISWAP_V2' || label === 'PROTOCOL_V2') {
    return 'V2'
  }
  if (label === 'V4' || label === '4' || label === 'UNISWAP_V4' || label === 'PROTOCOL_V4') {
    return 'V4'
  }
  if (label === 'V3' || label === '3' || label === 'UNISWAP_V3' || label === 'PROTOCOL_V3') {
    return 'V3'
  }
  return null
}

export function localTransactionHashKey(
  tx: Pick<LocalTransactionDataSource, 'id' | 'hash' | 'transactionHash'>,
): string | null {
  const key = (tx.hash || tx.transactionHash || tx.id || '').trim().toLowerCase()
  return key || null
}

/**
 * Keep at most one local row per on-chain hash. When duplicates disagree on version, prefer V4 > V3 > V2.
 */
export function dedupeLocalTransactionsByHash(
  transactions: LocalTransactionDataSource[],
): LocalTransactionDataSource[] {
  const withoutHash: LocalTransactionDataSource[] = []
  const byHash = new Map<string, LocalTransactionDataSource>()

  for (const tx of transactions) {
    const hash = localTransactionHashKey(tx)
    if (!hash) {
      withoutHash.push(tx)
      continue
    }

    const existing = byHash.get(hash)
    if (!existing) {
      byHash.set(hash, tx)
      continue
    }

    const existingVersion = normalizeLocalTransactionProtocolVersion(existing)
    const nextVersion = normalizeLocalTransactionProtocolVersion(tx)
    const existingRank = existingVersion ? PROTOCOL_VERSION_RANK[existingVersion] : 0
    const nextRank = nextVersion ? PROTOCOL_VERSION_RANK[nextVersion] : 0
    if (nextRank > existingRank) {
      byHash.set(hash, tx)
    }
  }

  return [...byHash.values(), ...withoutHash]
}
