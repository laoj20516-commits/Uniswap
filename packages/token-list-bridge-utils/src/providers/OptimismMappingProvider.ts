import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import optimismMappings from '../local_mappings/optimism.mappings.js'

/**
 * L1→L2(Optimism) mappings from local_mappings (synced from tokenlist bridgeInfo).
 * Keeps build offline-capable and in sync with other chains using local_mappings.
 */
export class OptimismMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    return optimismMappings as MappedTokenData
  }
}
