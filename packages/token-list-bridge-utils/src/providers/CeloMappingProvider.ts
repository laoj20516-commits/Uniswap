import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import celoMappings from '../local_mappings/celo.mappings.js'

// barring a better external source, we use a local source of mappings for celo
export class CeloMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    return celoMappings as MappedTokenData
  }
}
