import {
  concat,
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  isHex,
  keccak256,
  parseAbi,
  type Address,
  type Hex,
} from 'viem'
import type { CanonicalCall } from '../accountAdapter.js'

/** AmbireAccount7702 on Sepolia (ambire-common `EIP_7702_AMBIRE_ACCOUNT`); pins EntryPoint v0.7. */
export const AMBIRE_ACCOUNT_7702_SEPOLIA: Address = getAddress('0x5A7FC11397E9a8AD41BF10bf13F22B0a63f96f6d')
/** Runtime code hash read on Sepolia 2026-10-19; the deployment config must restate it. */
export const AMBIRE_ACCOUNT_7702_SEPOLIA_CODE_HASH: Hex =
  '0x386e55cb86f9a31fdb7926ceab54847aa4542b7a0517216144a956982a21ade3'

export const ambireAccountAbi = parseAbi([
  'function executeBySender((address to, uint256 value, bytes data)[] calls) payable',
])

/** EIP-7702 delegation indicator written to the EOA's code: `0xef0100 ‖ implementation`. */
export function delegationDesignator(implementation: Address): Hex {
  return concat(['0xef0100', getAddress(implementation)])
}

export function encodeAmbireExecuteBySender(calls: readonly CanonicalCall[]): Hex {
  return encodeFunctionData({
    abi: ambireAccountAbi,
    functionName: 'executeBySender',
    args: [calls.map((call) => ({ to: getAddress(call.to), value: call.value, data: call.data }))],
  })
}

/**
 * The calls of an `executeBySender` callData, or null when it is anything else. Only the canonical
 * ABI encoding is accepted: trailing or non-standard bytes that decode to the same calls are refused.
 */
export function decodeAmbireExecuteBySender(callData: Hex): CanonicalCall[] | null {
  let calls: CanonicalCall[]
  try {
    const decoded = decodeFunctionData({ abi: ambireAccountAbi, data: callData })
    calls = decoded.args[0].map((call) => ({ to: getAddress(call.to), value: call.value, data: call.data }))
  } catch {
    return null
  }
  return encodeAmbireExecuteBySender(calls).toLowerCase() === callData.toLowerCase() ? calls : null
}

export type Eoa7702DelegationState =
  | { kind: 'UNDELEGATED' }
  | { kind: 'AMBIRE_DELEGATED'; implementation: Address }
  | { kind: 'FOREIGN'; code: Hex }

/**
 * What the EOA's code says about its delegation. Only an exact designator to `implementation`
 * counts as delegated; any other code (another delegate, a contract) is foreign.
 */
export function classifyEoa7702Code(code: Hex | undefined, implementation: Address): Eoa7702DelegationState {
  if (code === undefined || code === '0x') return { kind: 'UNDELEGATED' }
  if (isHex(code) && code.toLowerCase() === delegationDesignator(implementation).toLowerCase()) {
    return { kind: 'AMBIRE_DELEGATED', implementation: getAddress(implementation) }
  }
  return { kind: 'FOREIGN', code }
}

/** The implementation's runtime code must hash to the pinned value; a missing or changed contract is refused. */
export function implementationCodeMatches(code: Hex | undefined, pinnedCodeHash: Hex): boolean {
  return code !== undefined && code !== '0x' && keccak256(code).toLowerCase() === pinnedCodeHash.toLowerCase()
}
