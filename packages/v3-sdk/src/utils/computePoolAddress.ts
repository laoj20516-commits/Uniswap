import { defaultAbiCoder } from '@ethersproject/abi'
import { getCreate2Address } from '@ethersproject/address'
import { keccak256 } from '@ethersproject/solidity'
import { Token } from '@laotl5342/sdk-core'
import { FeeAmount, POOL_INIT_CODE_HASH } from '../constants.js'

const EVM_HEX_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/

/** Maps non-EVM mints (e.g. Solana base58) to a deterministic 20-byte pseudo-address for CREATE2 encoding only. */
function tokenAddressForPoolEncoding(address: string): string {
  if (EVM_HEX_ADDRESS_RE.test(address)) {
    return address
  }
  const hash = keccak256(['string'], [address])
  return `0x${hash.slice(2, 42)}`
}

/**
 * Computes a pool address
 * @param factoryAddress The Uniswap V3 factory address
 * @param tokenA The first token of the pair, irrespective of sort order
 * @param tokenB The second token of the pair, irrespective of sort order
 * @param fee The fee tier of the pool
 * @param initCodeHashManualOverride Override the init code hash used to compute the pool address if necessary
 * @returns The pool address
 */
export function computePoolAddress({
  factoryAddress,
  tokenA,
  tokenB,
  fee,
  initCodeHashManualOverride
}: {
  factoryAddress: string
  tokenA: Token
  tokenB: Token
  fee: FeeAmount
  /** Kept for cross-sdk compatibility; not required for v3 create2 address derivation. */
  chainId?: number
  initCodeHashManualOverride?: string
}): string {
  const [token0, token1] = tokenA.sortsBefore(tokenB) ? [tokenA, tokenB] : [tokenB, tokenA] // does safety checks
  return getCreate2Address(
    factoryAddress,
    keccak256(
      ['bytes'],
      [defaultAbiCoder.encode(
        ['address', 'address', 'uint24'],
        [tokenAddressForPoolEncoding(token0.address), tokenAddressForPoolEncoding(token1.address), fee],
      )]
    ),
    initCodeHashManualOverride ?? POOL_INIT_CODE_HASH
  )
}
