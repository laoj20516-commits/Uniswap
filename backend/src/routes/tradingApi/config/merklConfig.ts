/**
 * Merkl Config
 *
 * Angle Merkl reward distribution. Used for claim_lp_rewards endpoint.
 * @see https://docs.merkl.xyz/integrate-merkl/app
 * @see https://app.merkl.xyz/status (Distributor addresses per chain)
 */

import { ChainId } from '../../../types/tradingApi.js'

const MERKL_API_BASE = 'https://api.merkl.xyz'
const DEFAULT_DISTRIBUTOR_ETH = '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae' as const

/** Merkl Distributor addresses by chain (from Merkl status page) */
export const MERKL_DISTRIBUTOR_BY_CHAIN: Partial<Record<ChainId | number, string>> = {
  [ChainId._1]: DEFAULT_DISTRIBUTOR_ETH,
  [ChainId._10]: '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae',
  [ChainId._137]: '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae',
  [ChainId._42161]: '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae',
  [ChainId._8453]: '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae',
  [ChainId._324]: '0x3Ef3D8bA38EBe18DB133cEc108f4D14CE00Dd9Ae',
}

export function getMerklApiBase(): string {
  return process.env.MERKL_API_BASE ?? MERKL_API_BASE
}

export function getMerklDistributorAddress(chainId: number): string | null {
  return MERKL_DISTRIBUTOR_BY_CHAIN[chainId] ?? null
}
