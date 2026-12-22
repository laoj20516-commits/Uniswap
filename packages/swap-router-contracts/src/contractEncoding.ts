/**
 * Runtime ethers v5 Interface + encode/decode helpers for SwapRouter02.
 * ABIs sourced from compiled Hardhat artefacts (ISwapRouter02 / SwapRouter02).
 */
import { Interface } from '@laotl5342/ethers-lib-utils'
import { SWAP_ROUTER_02_ADDRESSES } from '@laotl5342/sdk-core'
import type { JsonFragment } from '@ethersproject/abi'
import ISwapRouter02Artifact from '../artifacts/contracts/interfaces/ISwapRouter02.sol/ISwapRouter02.json'
import SwapRouter02Artifact from '../artifacts/contracts/SwapRouter02.sol/SwapRouter02.json'
import IMulticallExtendedArtifact from '../artifacts/contracts/interfaces/IMulticallExtended.sol/IMulticallExtended.json'
import IPeripheryPaymentsWithFeeExtendedArtifact from '../artifacts/contracts/interfaces/IPeripheryPaymentsWithFeeExtended.sol/IPeripheryPaymentsWithFeeExtended.json'
import IApproveAndCallArtifact from '../artifacts/contracts/interfaces/IApproveAndCall.sol/IApproveAndCall.json'

/** ISwapRouter02 — swap + multicall surface (matches router-sdk SwapRouter.INTERFACE). */
export const ISwapRouter02_ABI = ISwapRouter02Artifact.abi as JsonFragment[]

/** Full SwapRouter02 implementation ABI — includes periphery helpers for calldata/revert decode. */
export const SWAP_ROUTER02_CONTRACT_ABI = SwapRouter02Artifact.abi as JsonFragment[]

export const IMulticallExtended_ABI = IMulticallExtendedArtifact.abi as JsonFragment[]
export const IPeripheryPaymentsWithFeeExtended_ABI = IPeripheryPaymentsWithFeeExtendedArtifact.abi as JsonFragment[]
export const IApproveAndCall_ABI = IApproveAndCallArtifact.abi as JsonFragment[]

export const ISwapRouter02_INTERFACE = new Interface(ISwapRouter02_ABI)

export const SWAP_ROUTER02_INTERFACE = new Interface(SWAP_ROUTER02_CONTRACT_ABI)

export const IMulticallExtended_INTERFACE = new Interface(IMulticallExtended_ABI)

export const IPeripheryPaymentsWithFeeExtended_INTERFACE = new Interface(IPeripheryPaymentsWithFeeExtended_ABI)

export const IApproveAndCall_INTERFACE = new Interface(IApproveAndCall_ABI)

/** Mainnet fallback when sdk-core has no deployment for chainId (matches AlphaRouter / SOR). */
export const SWAP_ROUTER02_MAINNET_FALLBACK = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45'

export function resolveSwapRouter02Address(chainId: number): string {
  const fromSdk = SWAP_ROUTER_02_ADDRESSES(chainId)
  if (typeof fromSdk === 'string' && fromSdk.trim() !== '') {
    return fromSdk.trim()
  }
  return SWAP_ROUTER02_MAINNET_FALLBACK
}

export type ParsedSwapRouter02Call = {
  functionName: string
  signature: string
  args: unknown[]
  /** Present when the outer call is a multicall wrapper. */
  innerCalls?: ParsedSwapRouter02Call[]
}

function parseInnerSwapRouter02Call(calldata: string): ParsedSwapRouter02Call | null {
  if (typeof calldata !== 'string' || !calldata.startsWith('0x') || calldata.length < 10) {
    return null
  }
  try {
    const parsed = ISwapRouter02_INTERFACE.parseTransaction({ data: calldata })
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
  if (signature === 'multicall(uint256,bytes[])' || signature === 'multicall(bytes32,bytes[])') {
    const batch = parsed.args[1] as string[]
    return Array.isArray(batch) ? batch : []
  }
  // ethers may surface bare name `multicall` — pick the bytes[] batch from args
  for (let i = parsed.args.length - 1; i >= 0; i--) {
    const arg = parsed.args[i]
    if (Array.isArray(arg) && arg.length > 0 && arg.every((x) => typeof x === 'string' && x.startsWith('0x'))) {
      return arg as string[]
    }
  }
  return []
}

/** Decode SwapRouter02 top-level calldata; expands multicall batches into innerCalls. */
export function parseSwapRouter02Calldata(calldata: string): ParsedSwapRouter02Call | null {
  if (typeof calldata !== 'string' || !calldata.startsWith('0x') || calldata.length < 10) {
    return null
  }
  try {
    const parsed = SWAP_ROUTER02_INTERFACE.parseTransaction({ data: calldata })
    const result: ParsedSwapRouter02Call = {
      functionName: parsed.name,
      signature: parsed.signature,
      args: [...parsed.args],
    }
    if (parsed.name.startsWith('multicall') || parsed.signature.startsWith('multicall')) {
      const inner = extractMulticallInnerCalldata(parsed)
        .map(parseInnerSwapRouter02Call)
        .filter((c): c is ParsedSwapRouter02Call => c !== null)
      if (inner.length > 0) {
        result.innerCalls = inner
      }
    }
    return result
  } catch {
    return null
  }
}

/** Parse SwapRouter02 custom error from revert data; returns null when not a known custom error. */
export function decodeSwapRouter02Revert(
  revertData: string,
): ReturnType<Interface['parseError']> | null {
  if (typeof revertData !== 'string' || !revertData.startsWith('0x') || revertData.length < 10) {
    return null
  }
  try {
    return SWAP_ROUTER02_INTERFACE.parseError(revertData)
  } catch {
    try {
      return ISwapRouter02_INTERFACE.parseError(revertData)
    } catch {
      return null
    }
  }
}

/** Encode calldata with the ISwapRouter02 ABI (same surface router-sdk SwapRouter uses). */
export function encodeSwapRouter02Function(
  functionName: string,
  args: unknown[],
): string {
  return ISwapRouter02_INTERFACE.encodeFunctionData(functionName, args)
}
