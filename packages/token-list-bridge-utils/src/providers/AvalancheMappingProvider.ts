import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import avaxMappings from '../local_mappings/avax.mappings.js'

// barring a better external source, we use a local source of mappings for avalanche
export class AvalancheMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    const tokens = avaxMappings as MappedTokenData
    return tokens
  }
}
