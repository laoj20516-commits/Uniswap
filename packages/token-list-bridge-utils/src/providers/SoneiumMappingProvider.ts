import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import soneiumMappings from '../local_mappings/soneium.mappings.js'

// we use a local source of mappings for soneium
export class SoneiumMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    const tokens = soneiumMappings as MappedTokenData
    return tokens
  }
}
