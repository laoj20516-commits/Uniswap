/**
 * Test stub for graphql/utils/prefetch (avoids import.meta in Jest).
 */
import type { Chain } from '../../types/chain.js'
import type { LocalPoolDataSource } from '../../types/dataSource.types.js'

export async function prefetchTokenData(
  _tokens: Array<{ chain: Chain; address: string }>,
  _options?: Record<string, unknown>
): Promise<void> {
  // no-op
}

export function extractTokensFromPool(
  _pool: LocalPoolDataSource | { token0?: { id?: string }; token1?: { id?: string }; chain?: Chain },
  _fallbackChain?: Chain
): Array<{ chain: Chain; address: string }> {
  return []
}

export function extractTokensFromPools(
  _pools: Array<LocalPoolDataSource | { token0?: { id?: string }; token1?: { id?: string }; chain?: Chain }>,
  _fallbackChain?: Chain
): Array<{ chain: Chain; address: string }> {
  return []
}

export async function prefetchTokensFromPools(
  _pools: Array<LocalPoolDataSource | { token0?: { id?: string }; token1?: { id?: string }; chain?: Chain }>,
  _options?: Record<string, unknown>
): Promise<void> {
  // no-op
}
