import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  EIP7702_SUPPORTED_CHAIN_IDS,
  isEip7702SupportedChainId,
} from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'

describe('EIP7702 supported chains', () => {
  it('should include mainnet and exclude Solana', () => {
    expect(EIP7702_SUPPORTED_CHAIN_IDS).toContain(UniverseChainId.Mainnet)
    expect(EIP7702_SUPPORTED_CHAIN_IDS).not.toContain(UniverseChainId.Solana)
  })

  it('should validate chain membership', () => {
    expect(isEip7702SupportedChainId(UniverseChainId.Base)).toBe(true)
    expect(isEip7702SupportedChainId(999999)).toBe(false)
    expect(isEip7702SupportedChainId(undefined)).toBe(false)
  })
})
