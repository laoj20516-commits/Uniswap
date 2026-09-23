/**
 * On-chain calldata encoding for Universal Router execute() and standard WETH9 wrap/unwrap.
 * ABIs sourced from compiled artefacts (IUniversalRouter / UniversalRouter) and @laotl5342/v3-periphery WETH9.
 */
import type { JsonFragment } from '@ethersproject/abi'
import { Interface } from '@laotl5342/ethers-lib-utils'
import WETH9Artifact from '@laotl5342/v3-periphery/test/contracts/WETH9.json'
import type { BigNumberish } from 'ethers'
import IUniversalRouterArtifact from '../artifacts/contracts/interfaces/IUniversalRouter.sol/IUniversalRouter.json'
import UniversalRouterArtifact from '../artifacts/contracts/UniversalRouter.sol/UniversalRouter.json'

/**
 * Hardhat flattens identical custom errors from multiple libraries into the artifact ABI
 * (e.g. BytesLib + CalldataDecoder both emit `SliceOutOfBounds()`). ethers Interface logs
 * "duplicate definition" for those — drop exact duplicates before constructing Interface.
 */
export function dedupeAbiFragments(abi: readonly JsonFragment[]): JsonFragment[] {
  const seen = new Set<string>()
  const out: JsonFragment[] = []
  for (const fragment of abi) {
    const key = JSON.stringify({
      type: fragment.type,
      name: fragment.name,
      inputs: fragment.inputs,
      outputs: fragment.outputs,
      stateMutability: fragment.stateMutability,
      anonymous: fragment.anonymous,
    })
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    out.push(fragment)
  }
  return out
}

/** IUniversalRouter — execute() overloads only (matches deployed UR interface surface). */
export const UNIVERSAL_ROUTER_EXECUTE_ABI = IUniversalRouterArtifact.abi as JsonFragment[]

/** Full UniversalRouter implementation ABI — includes V4 errors and all custom errors for revert decoding. */
export const UNIVERSAL_ROUTER_CONTRACT_ABI = dedupeAbiFragments(UniversalRouterArtifact.abi as JsonFragment[])

export const UNIVERSAL_ROUTER_INTERFACE = new Interface(UNIVERSAL_ROUTER_CONTRACT_ABI)

const UNIVERSAL_ROUTER_EXECUTE_INTERFACE = new Interface(UNIVERSAL_ROUTER_EXECUTE_ABI)

const WETH9_INTERFACE = new Interface(WETH9Artifact.abi as JsonFragment[])

/** Parse Universal Router custom error from eth_call / estimateGas revert data. */
export function parseUniversalRouterRevertError(revertData: string): ReturnType<Interface['parseError']> {
  return UNIVERSAL_ROUTER_INTERFACE.parseError(revertData)
}

/** Encode UniversalRouter.execute(commands, inputs, deadline) — matches deployed 0x66a989… URv2. */
export function encodeUniversalRouterExecute(commands: string, inputs: string[], deadline: BigNumberish): string {
  return UNIVERSAL_ROUTER_EXECUTE_INTERFACE.encodeFunctionData('execute', [commands, inputs, deadline])
}

/** Encode WETH9.deposit() — ETH sent via tx.value. */
export function encodeWeth9Deposit(): string {
  return WETH9_INTERFACE.encodeFunctionData('deposit', [])
}

/** Encode WETH9.withdraw(uint256). */
export function encodeWeth9Withdraw(amount: BigNumberish): string {
  return WETH9_INTERFACE.encodeFunctionData('withdraw', [amount])
}
