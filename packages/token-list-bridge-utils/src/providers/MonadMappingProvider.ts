import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import monadMappings from '../local_mappings/monad.mappings.js'

// we use a local source of mappings for monad
export class MonadMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    const tokens = monadMappings as MappedTokenData
    return tokens
  }
}
