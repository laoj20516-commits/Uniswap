import { INTERNAL_JSON_RPC_ERROR_CODE } from 'constants/misc'
import { UniswapInterfaceMulticall } from 'uniswap/src/abis/types/v3'
import { getLogger } from 'utilities/src/logger/logger'

type MulticallSubcall = { target: string; callData: string; gasLimit: number }
type MulticallSubcallResult = { success: boolean; returnData: string }

/** Per-subcall gas limit for UniswapInterfaceMulticall batches (NPM / ERC-20 metadata). */
export const DEFAULT_MULTICALL_GAS_LIMIT = 1_000_000

/**
 * Runs UniswapInterfaceMulticall with automatic binary split when the RPC rejects
 * oversized batches (Infura: gas > ~10× block limit).
 */
export async function chunkedMulticall(
  multicall: UniswapInterfaceMulticall,
  calls: MulticallSubcall[],
  context = 'chunkedMulticall',
): Promise<MulticallSubcallResult[]> {
  if (calls.length === 0) {
    return []
  }

  try {
    return (await multicall.callStatic.multicall(calls)).returnData
  } catch (error: unknown) {
    const err = error as { code?: number; message?: string }
    const isGasError =
      err.code === INTERNAL_JSON_RPC_ERROR_CODE ||
      err.message?.indexOf('execution ran out of gas') !== -1

    if (isGasError && calls.length > 1) {
      const half = Math.floor(calls.length / 2)
      const [first, second] = await Promise.all([
        chunkedMulticall(multicall, calls.slice(0, half), context),
        chunkedMulticall(multicall, calls.slice(half), context),
      ])
      return [...first, ...second]
    }

    getLogger().debug(context, 'chunkedMulticall', 'Error fetching chunk', {
      error,
      extra: { callCount: calls.length },
    })
    throw error
  }
}
