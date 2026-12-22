import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  ensip11EvmCoinType,
  universeChainIdToEnsAddrCoinType,
} from 'uniswap/src/features/ens/ensCoinType'
import { SLIP44_SOLANA_ENS_COIN_TYPE } from 'uniswap/src/features/ens/ensSlip44Solana'

describe('ensCoinType', () => {
  describe('ensip11EvmCoinType', () => {
    it('should match ENS docs examples for Base and Arbitrum', () => {
      expect(ensip11EvmCoinType(8453)).toBe(2147492101)
      expect(ensip11EvmCoinType(42161)).toBe(2147525809)
    })
  })

  describe('universeChainIdToEnsAddrCoinType', () => {
    it('should return undefined for mainnet and unset chain (default resolver addr)', () => {
      expect(universeChainIdToEnsAddrCoinType(undefined)).toBeUndefined()
      expect(universeChainIdToEnsAddrCoinType(UniverseChainId.Mainnet)).toBeUndefined()
    })

    it('should return SLIP-44 501 for Solana', () => {
      expect(universeChainIdToEnsAddrCoinType(UniverseChainId.Solana)).toBe(
        SLIP44_SOLANA_ENS_COIN_TYPE,
      )
    })

    it('should return ENSIP-11 coin type for Base', () => {
      expect(universeChainIdToEnsAddrCoinType(UniverseChainId.Base)).toBe(2147492101)
    })
  })
})
