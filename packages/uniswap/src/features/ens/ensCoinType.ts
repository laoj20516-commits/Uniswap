import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { SLIP44_SOLANA_ENS_COIN_TYPE } from 'uniswap/src/features/ens/ensSlip44Solana'

/**
 * ENSIP-11: EVM chain address records use coinType = 0x80000000 | chainId (uint32).
 * @see https://docs.ens.domains/web/resolution#multichain-addresses
 */
export function ensip11EvmCoinType(evmChainId: number): number {
  // ENSIP-11 uint32 coin type: high bit + chainId, masked (see ENS docs).
  // eslint-disable-next-line no-bitwise -- spec uses 32-bit OR/AND on coin type bits
  return Number((BigInt(0x80000000) | BigInt(evmChainId)) & BigInt(0xffffffff))
}

/**
 * Coin type for `getEnsAddress` on Ethereum L1 (via Universal Resolver).
 * - `undefined` → omit `coinType` (resolver default = Ethereum mainnet / SLIP-44 60).
 * - `501` → Solana (SLIP-0044); decode bytes → Base58 in `getAddressFetch`.
 */
export function universeChainIdToEnsAddrCoinType(
  chainId: UniverseChainId | undefined,
): number | undefined {
  if (chainId === undefined) {
    return undefined
  }
  if (chainId === UniverseChainId.Solana) {
    return SLIP44_SOLANA_ENS_COIN_TYPE
  }
  if (chainId === UniverseChainId.Mainnet) {
    return undefined
  }
  return ensip11EvmCoinType(getChainInfo(chainId).id)
}
