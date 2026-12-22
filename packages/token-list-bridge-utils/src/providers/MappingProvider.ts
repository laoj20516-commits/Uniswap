import {
  MappedTokenData,
  GenericMappedTokenData,
  PolygonMappedTokenData,
} from '../constants/types.js'

export interface MappingProvider {
  provide(): Promise<
    PolygonMappedTokenData | GenericMappedTokenData | MappedTokenData
  >
}
