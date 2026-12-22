import { MappingProvider } from './MappingProvider.js'
import { MappedTokenData } from '../constants/types.js'
import polygonMappings from '../local_mappings/polygon.mappings.js'

/**
 * L1→L2(Polygon) mappings from local_mappings/polygon.json.
 * Populate from INPUT_URL via: yarn build:polygon-mappings
 */
export class PolygonMappingProvider implements MappingProvider {
  async provide(): Promise<MappedTokenData> {
    return polygonMappings as MappedTokenData
  }
}
