/**
 * Build V2/V3 poolId (64-char / bytes32 alias) → contract address (42-char) maps from local pool rows.
 * Used by consolidateDataSource (persist to unifiedDataSource.json) and localDataService (runtime cache).
 */
import { getChainId } from '../graphql/client.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import type { Chain } from '../types/chain.js'
import type { LocalPoolDataSource } from '../types/dataSource.types.js'
import {
  addressToBytes32PoolId,
  getOfficialPoolIdToAddressForChain,
} from './officialMainnetPoolIdToAddress.js'

/** Normalize 64/66-char poolId to 66-char (0x + 64 hex) for map keys. */
export function normalizePoolId64ForMap(poolId: string): string | null {
  const t = poolId.trim().toLowerCase()
  if (/^0x[a-f0-9]{64}$/.test(t)) {
    return t
  }
  if (/^0x[a-f0-9]{62}$/.test(t)) {
    return `0x00${t.slice(2)}`
  }
  return null
}

export function resolvePoolChainIdFromLocalPool(pool: LocalPoolDataSource): number | null {
  if (pool.chain) {
    try {
      const chainId = getChainId(pool.chain as Chain)
      if (chainId !== null) {
        return Number(chainId)
      }
    } catch {
      // ignore
    }
  }
  if (pool.chainId !== undefined && pool.chainId !== null) {
    const parsed = Number.parseInt(String(pool.chainId), 10)
    if (!Number.isNaN(parsed) && parsed >= 0) {
      return parsed
    }
  }
  if (pool.id && typeof pool.id === 'string') {
    const [idPart] = pool.id.split(':')
    if (idPart) {
      const parsed = Number.parseInt(idPart, 10)
      if (!Number.isNaN(parsed) && parsed >= 0) {
        return parsed
      }
    }
  }
  return null
}

export type BuildPoolIdToAddressMapOptions = {
  /** Lowest-priority base entries (e.g. manual overrides from prior unifiedDataSource.json). */
  baseMap?: Record<string, string>
}

/**
 * Per-chain poolId → address map.
 * Merge order: baseMap → derive from pools → official mainnet overlay.
 */
export function buildPoolIdToAddressMapForChain(
  pools: LocalPoolDataSource[],
  chainId: number,
  options?: BuildPoolIdToAddressMapOptions,
): Record<string, string> {
  const result: Record<string, string> = { ...(options?.baseMap ?? {}) }

  for (const pool of pools) {
    const pv = pool.protocolVersion
    if (pv !== 'V2' && pv !== 'V3') {
      continue
    }

    const poolChainId = resolvePoolChainIdFromLocalPool(pool)
    if (poolChainId !== chainId) {
      continue
    }

    const addr42 =
      (pool.address &&
        (AddressValidator.sanitizePool(pool.address, pv) ||
          AddressValidator.sanitize(pool.address))) ||
      (pool.id && /^0x[a-f0-9]{40}$/i.test(pool.id.trim()) ? pool.id.trim().toLowerCase() : null)
    if (!addr42) {
      continue
    }

    const id64 =
      (pool.id && normalizePoolId64ForMap(pool.id)) ||
      ('poolId' in pool && pool.poolId && normalizePoolId64ForMap(pool.poolId))
    if (id64) {
      result[id64] = addr42
    }
    result[addr42] = addr42
    const bytes32FromAddr = addressToBytes32PoolId(addr42)
    if (bytes32FromAddr && !result[bytes32FromAddr]) {
      result[bytes32FromAddr] = addr42
    }
  }

  const officialPoolIdToAddress = getOfficialPoolIdToAddressForChain(chainId)
  for (const [poolId64, addr42] of Object.entries(officialPoolIdToAddress)) {
    result[poolId64] = addr42
  }

  return result
}

export type BuildPoolIdToAddressMapAllChainsOptions = {
  /** Prior unifiedDataSource.poolIdToAddress — preserved as base layer per chain. */
  existingByChain?: Record<string, Record<string, string>>
}

/** Build poolIdToAddress for all chains present in pools (plus chains with existing entries). */
export function buildPoolIdToAddressMapAllChains(
  pools: LocalPoolDataSource[],
  options?: BuildPoolIdToAddressMapAllChainsOptions,
): Record<string, Record<string, string>> {
  const chainIds = new Set<number>()

  for (const pool of pools) {
    const cid = resolvePoolChainIdFromLocalPool(pool)
    if (cid != null) {
      chainIds.add(cid)
    }
  }

  if (options?.existingByChain) {
    for (const key of Object.keys(options.existingByChain)) {
      const parsed = Number.parseInt(key, 10)
      if (!Number.isNaN(parsed)) {
        chainIds.add(parsed)
      }
    }
  }

  // Official mainnet hub pools overlay applies on chain 1.
  chainIds.add(1)

  const result: Record<string, Record<string, string>> = {}
  for (const chainId of chainIds) {
    const baseMap = options?.existingByChain?.[String(chainId)]
    const map = buildPoolIdToAddressMapForChain(pools, chainId, { baseMap })
    if (Object.keys(map).length > 0) {
      result[String(chainId)] = map
    }
  }

  return result
}
