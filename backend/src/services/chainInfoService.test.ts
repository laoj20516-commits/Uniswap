import { describe, expect, it } from '@jest/globals'

import { GQL_MAINNET_CHAIN_IDS } from '../constants/universeChains.js'
import {
  buildMainnetSupportedChainsFromGqlOrder,
  getAllSupportedChainsInfo,
} from './chainInfoService.js'

describe('chainInfoService', () => {
  it('should build GET /v1/chains list from GQL mainnet order without local token merge', () => {
    const startMs = Date.now()
    const chains = getAllSupportedChainsInfo()
    const durationMs = Date.now() - startMs

    expect(chains.length).toBe(GQL_MAINNET_CHAIN_IDS.length)
    expect(chains.map((c) => c.id)).toEqual([...GQL_MAINNET_CHAIN_IDS])
    expect(durationMs).toBeLessThan(5000)
  })

  it('should match buildMainnetSupportedChainsFromGqlOrder helper', () => {
    expect(getAllSupportedChainsInfo()).toEqual(buildMainnetSupportedChainsFromGqlOrder())
  })
})
