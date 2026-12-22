import { ChainId as SdkCoreChainId } from '@laotl5342/sdk-core'
import {
  CHAINIFY_L2_CHAIN_IDS,
  CHAINS_WITH_MAPPING_PROVIDERS,
  ChainId,
} from './chainId.js'

describe('chainId (sdk-core alignment)', () => {
  it('should re-export the same ChainId enum as @laotl5342/sdk-core', () => {
    expect(ChainId.MAINNET).toBe(SdkCoreChainId.MAINNET)
    expect(ChainId.MONAD).toBe(SdkCoreChainId.MONAD)
    expect(ChainId.UNICHAIN).toBe(SdkCoreChainId.UNICHAIN)
    expect(ChainId.BLAST).toBe(SdkCoreChainId.BLAST)
  })

  it('should list only sdk-core ChainId members in CHAINIFY_L2_CHAIN_IDS', () => {
    const sdkValues = new Set(Object.values(SdkCoreChainId).filter((v) => typeof v === 'number'))
    for (const id of CHAINIFY_L2_CHAIN_IDS) {
      expect(sdkValues.has(id)).toBe(true)
    }
  })

  it('should keep CHAINS_WITH_MAPPING_PROVIDERS as subset of CHAINIFY_L2_CHAIN_IDS', () => {
    const chainifySet = new Set<number>(CHAINIFY_L2_CHAIN_IDS)
    for (const id of CHAINS_WITH_MAPPING_PROVIDERS) {
      expect(chainifySet.has(id)).toBe(true)
    }
  })

})
