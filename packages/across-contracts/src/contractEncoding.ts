/**
 * Across SpokePool calldata parse + revert decode for bridge swapTx monitoring.
 * ABIs aligned with across-protocol/contracts V3SpokePoolInterface (subset).
 */
import { Interface } from '@laotl5342/ethers-lib-utils'
import type { JsonFragment } from '@ethersproject/abi'
import { SPOKE_POOL_ABI } from './spokePoolAbi.js'
import {
  getAcrossSwapTargetAddresses,
  isKnownAcrossSwapTarget,
} from './spokePoolAddresses.js'

export {
  ACROSS_DEPLOYED_SPOKE_POOLS,
  ACROSS_ETHEREUM_SPOKE_POOL,
  getAcrossChainContracts,
  getAcrossSwapTargetAddresses,
  isEvmAddress,
  isKnownAcrossSwapTarget,
  resolveSpokePoolAddress,
} from './spokePoolAddresses.js'

export { SPOKE_POOL_ABI, SPOKE_POOL_ERROR_FRAGMENTS, SPOKE_POOL_FUNCTION_FRAGMENTS } from './spokePoolAbi.js'

export const SPOKE_POOL_INTERFACE = new Interface(SPOKE_POOL_ABI as JsonFragment[])

export type ParsedAcrossSwapCall = {
  functionName: string
  signature: string
  args: unknown[]
  innerCalls?: ParsedAcrossSwapCall[]
}

function parseInnerAcrossCall(calldata: string): ParsedAcrossSwapCall | null {
  if (typeof calldata !== 'string' || !calldata.startsWith('0x') || calldata.length < 10) {
    return null
  }
  try {
    const parsed = SPOKE_POOL_INTERFACE.parseTransaction({ data: calldata })
    return {
      functionName: parsed.name,
      signature: parsed.signature,
      args: [...parsed.args],
    }
  } catch {
    return null
  }
}

function extractMulticallInnerCalldata(parsed: ReturnType<Interface['parseTransaction']>): string[] {
  const signature = parsed.signature
  if (signature === 'multicall(bytes[])') {
    const batch = parsed.args[0] as string[]
    return Array.isArray(batch) ? batch : []
  }
  if (signature === 'multicall(uint256,bytes[])') {
    const batch = parsed.args[1] as string[]
    return Array.isArray(batch) ? batch : []
  }
  for (let i = parsed.args.length - 1; i >= 0; i--) {
    const arg = parsed.args[i]
    if (Array.isArray(arg) && arg.length > 0 && arg.every((x) => typeof x === 'string' && x.startsWith('0x'))) {
      return arg as string[]
    }
  }
  return []
}

/** Decode Across swapTx calldata (depositV3 / deposit / multicall batches). */
export function parseAcrossSwapCalldata(calldata: string): ParsedAcrossSwapCall | null {
  if (typeof calldata !== 'string' || !calldata.startsWith('0x') || calldata.length < 10) {
    return null
  }
  try {
    const parsed = SPOKE_POOL_INTERFACE.parseTransaction({ data: calldata })
    const result: ParsedAcrossSwapCall = {
      functionName: parsed.name,
      signature: parsed.signature,
      args: [...parsed.args],
    }
    if (parsed.name.startsWith('multicall') || parsed.signature.startsWith('multicall')) {
      const inner = extractMulticallInnerCalldata(parsed)
        .map(parseInnerAcrossCall)
        .filter((c): c is ParsedAcrossSwapCall => c !== null)
      if (inner.length > 0) {
        result.innerCalls = inner
      }
    }
    return result
  } catch {
    return null
  }
}

export type ValidatedAcrossSwapTx = {
  chainId: number
  to: string
  isKnownTarget: boolean
  matchedTargets: string[]
  parsed: ParsedAcrossSwapCall | null
}

/** Validate swapTx.to against deployed Across contracts and optionally parse calldata. */
export function validateAcrossSwapTransaction(
  chainId: number,
  tx: { to: string; data?: string },
): ValidatedAcrossSwapTx {
  const isKnownTarget = isKnownAcrossSwapTarget(chainId, tx.to)
  const matchedTargets = isKnownTarget
    ? getAcrossSwapTargetAddresses(chainId).filter((addr) => addr.toLowerCase() === tx.to.toLowerCase())
    : []
  return {
    chainId,
    to: tx.to,
    isKnownTarget,
    matchedTargets,
    parsed: tx.data ? parseAcrossSwapCalldata(tx.data) : null,
  }
}

/** Parse Across SpokePool custom error from revert data; null when not a known custom error. */
export function decodeAcrossRevert(revertData: string): ReturnType<Interface['parseError']> | null {
  if (typeof revertData !== 'string' || !revertData.startsWith('0x') || revertData.length < 10) {
    return null
  }
  try {
    return SPOKE_POOL_INTERFACE.parseError(revertData)
  } catch {
    return null
  }
}
