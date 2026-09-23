import { NONFUNGIBLE_POSITION_MANAGER_ADDRESSES } from '@uniswap/sdk-core'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

/** Max parallel per-chain position fetches (legacy on-chain path; kept for RPC fixture tests). */
export const POSITION_FETCH_CONCURRENCY = 6

/** Chains that have a V3 NonfungiblePositionManager deployment in `@uniswap/sdk-core`. */
export function getPositionQueryChainIds(chains: UniverseChainId[]): UniverseChainId[] {
  return chains.filter((chainId) => NONFUNGIBLE_POSITION_MANAGER_ADDRESSES[chainId] != null)
}

type InterfaceMulticallResultEntry = {
  success: boolean
  returnData: string
}

/** Interface Multicall `multicall` may decode as `{ returnData }` or `[blockNumber, returnData]`. */
export function getInterfaceMulticallReturnData(raw: unknown): InterfaceMulticallResultEntry[] {
  const list = Array.isArray(raw) ? raw[1] : (raw as { returnData?: unknown })?.returnData
  if (!Array.isArray(list)) {
    return []
  }
  return list.map((entry) => {
    if (Array.isArray(entry)) {
      return { success: Boolean(entry[0]), returnData: String(entry[2]) }
    }
    const record = entry as InterfaceMulticallResultEntry
    return { success: record.success, returnData: record.returnData }
  })
}

/** NPM `multicall` entries are hex strings; some decoders return a single-element array wrapper. */
export function normalizeNpmMulticallReturnEntry(entry: unknown): string {
  if (typeof entry === 'string') {
    return entry
  }
  if (Array.isArray(entry) && typeof entry[0] === 'string') {
    return entry[0]
  }
  throw new Error('Unexpected NPM multicall return entry shape')
}

export async function runWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return []
  }
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  const workerCount = Math.min(Math.max(concurrency, 1), items.length)
  const workers = Array.from({ length: workerCount }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex
      nextIndex += 1
      results[index] = await fn(items[index]!)
    }
  })
  await Promise.all(workers)
  return results
}
