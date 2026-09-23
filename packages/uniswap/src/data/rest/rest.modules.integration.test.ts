/**
 * CI guard: `data/rest` modules that Jest can load without pulling ESM Connect-Query bundles from
 * `@uniswap` generated clients under `node_modules`.
 *
 * Connect hook files (exploreStats, getPair, searchTokens, …) import those ESM modules; they are
 * covered by fixture tests and app-level tests. This file locks the shared surface that remains
 * CommonJS-friendly in this package's Jest preset.
 */
jest.mock('uniswap/src/config', () => ({
  config: {
    apiBaseUrlV2Override: '',
  },
}))

import {
  ALL_NETWORKS_ARG,
  restQueryEnabled,
  uniswapGetTransport,
  uniswapPostTransport,
} from 'uniswap/src/data/rest/base'
import {
  CONVERSION_EVENTS,
  TWITTER_CONVERSION_URL,
} from 'uniswap/src/data/rest/conversionTracking/constants'
import { PlatformIdType } from 'uniswap/src/data/rest/conversionTracking/types'
import {
  fetchChallengeRequest,
  fetchCreateWalletRequest,
} from 'uniswap/src/data/rest/embeddedWallet/requests'
import { parseProtectionInfo, parseSafetyLevel } from 'uniswap/src/data/rest/utils'

describe('data/rest module graph (integration smoke, Jest-safe subset)', () => {
  it('should expose base helpers and transports', () => {
    expect(ALL_NETWORKS_ARG).toBe('ALL_NETWORKS')
    expect(typeof restQueryEnabled).toBe('function')
    expect(uniswapGetTransport).toBeDefined()
    expect(uniswapPostTransport).toBeDefined()
  })

  it('should expose REST parsing helpers', () => {
    expect(typeof parseSafetyLevel).toBe('function')
    expect(typeof parseProtectionInfo).toBe('function')
  })

  it('should expose conversion constants and enums', () => {
    expect(TWITTER_CONVERSION_URL).toContain('ads-api.x.com')
    expect(CONVERSION_EVENTS.Web.WalletConnected.length).toBeGreaterThan(0)
    expect(PlatformIdType.Google).toBe('gclid')
  })

  it('should expose embedded wallet fetch helpers', () => {
    expect(typeof fetchChallengeRequest).toBe('function')
    expect(typeof fetchCreateWalletRequest).toBe('function')
  })
})
