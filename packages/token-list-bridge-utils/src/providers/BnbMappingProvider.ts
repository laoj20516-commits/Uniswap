import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import bnbMappings from '../local_mappings/bnb.mappings.js'

// barring a better external source, we use a local source of mappings for bnb
export class BnbMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    const tokens = bnbMappings as MappedTokenData
    return tokens
  }
}
