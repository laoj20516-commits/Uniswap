import { describe, expect, it } from '@jest/globals'
import { mapUniversalRouterVersionForSor, UniversalRouterVersion } from './universalRouterVersion.js'

describe('mapUniversalRouterVersionForSor', () => {
  it('should map 1.2 / 2.0 / 2.2.0 to SDK enum string values', () => {
    expect(mapUniversalRouterVersionForSor('1.2')).toBe(UniversalRouterVersion.V1_2)
    expect(mapUniversalRouterVersionForSor('2.0')).toBe(UniversalRouterVersion.V2_0)
    expect(mapUniversalRouterVersionForSor('2.2.0')).toBe(UniversalRouterVersion.V2_2_0)
    expect(mapUniversalRouterVersionForSor(undefined)).toBe(UniversalRouterVersion.V2_0)
  })
})
