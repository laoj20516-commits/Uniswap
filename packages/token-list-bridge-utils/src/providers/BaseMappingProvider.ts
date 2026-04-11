import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import baseMappings from '../local_mappings/base.mappings.js'

/**
 * L1→L2(Base) mappings from local_mappings (synced from tokenlist bridgeInfo).
 * Keeps build offline-capable and aligned with other chains using local_mappings.
 */
export class BaseMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    return baseMappings as MappedTokenData
  }
}
