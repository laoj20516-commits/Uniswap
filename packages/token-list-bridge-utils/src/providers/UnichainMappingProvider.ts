import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import unichainMappings from '../local_mappings/unichain.mappings.js'

// we use a local source of mappings for unichain
export class UnichainMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    const tokens = unichainMappings as MappedTokenData
    return tokens
  }
}
