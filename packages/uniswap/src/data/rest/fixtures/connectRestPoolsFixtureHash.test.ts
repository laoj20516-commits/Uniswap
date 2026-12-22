import {
  normalizeAddressesDeep,
  poolsUnaryFixtureBasename,
  stableStringifyNormalizedJson,
} from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureHash'

describe('connectRestPoolsFixtureHash', () => {
  it('should lowercase addresses before hashing', () => {
    const canonical = '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc'
    const a = stableStringifyNormalizedJson({
      chainId: 1,
      pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
    })
    const b = stableStringifyNormalizedJson({
      chainId: 1,
      pairAddress: canonical,
    })
    expect(a).toBe(b)
    expect(a).toContain(canonical)
  })

  it('should sort object keys for stable stringify', () => {
    expect(stableStringifyNormalizedJson({ b: 1, a: 2 })).toBe(
      stableStringifyNormalizedJson({ a: 2, b: 1 }),
    )
  })

  /**
   * Parity with `node packages/uniswap/scripts/connectRestPoolsFixtureResolveOutFile.mjs`
   * (GetPair canonical wire from `GetPairRequest.fromJson(manifest.message).toJson()`).
   */
  it('should match Node resolver basename for manifest getPair sample', () => {
    expect(
      poolsUnaryFixtureBasename('GetPair', {
        chainId: 1,
        pairAddress: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
      }),
    ).toBe('GetPair.94a727d7a4dd0e65.json')
  })

  /**
   * Parity with `connectRestPoolsFixtureResolveOutFile.mjs` for manifest `getPool.chain1.usdcWeth.v3_03pct`
   * (wire after `GetPoolRequest.fromJson({ protocolVersion: 2 }).toJson()` → PROTOCOL_VERSION_V3 string).
   */
  it('should match Node resolver basename for manifest GetPool sample', () => {
    expect(
      poolsUnaryFixtureBasename('GetPool', {
        chainId: 1,
        poolId: '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8',
        protocolVersion: 'PROTOCOL_VERSION_V3',
      }),
    ).toBe('GetPool.20f65fe04178d0cc.json')
  })

  it('should match Node resolver basename for ListPositions page 2 (pageToken page_0_20)', () => {
    expect(
      poolsUnaryFixtureBasename('ListPositions', {
        address: '0xd8da6bf26964af9d7eed9e03e53415d37aa96045',
        chainIds: [1],
        pageSize: 20,
        pageToken: 'page_0_20',
      }),
    ).toBe('ListPositions.94e70e0d02698a0b.json')
  })

  /** Parity with manifest `getPosition.chain1.v4EthUsdt.anvilE2e` (Playwright get_position.json). */
  it('should match Node resolver basename for manifest V4 GetPosition sample', () => {
    expect(
      poolsUnaryFixtureBasename('GetPosition', {
        chainId: 1,
        protocolVersion: 'PROTOCOL_VERSION_V4',
        tokenId: '1',
        owner: '0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f',
      }),
    ).toBe('GetPosition.42f9b6052d39cc33.json')
  })

  /** Parity with manifest `listPositions.anvilE2e.chain1.open` (Pool / mini-portfolio open list). */
  it('should match Node resolver basename for manifest Anvil ListPositions sample', () => {
    expect(
      poolsUnaryFixtureBasename('ListPositions', {
        address: '0x23618e81e3f5cdf7f54c3d65f7fbc0abf5b21e8f',
        chainIds: [1],
        positionStatuses: ['POSITION_STATUS_IN_RANGE', 'POSITION_STATUS_OUT_OF_RANGE'],
        protocolVersions: [
          'PROTOCOL_VERSION_V2',
          'PROTOCOL_VERSION_V3',
          'PROTOCOL_VERSION_V4',
        ],
        includeHidden: true,
      }),
    ).toBe('ListPositions.5dc9638e24c0fd1a.json')
  })

  it('should normalize nested address fields', () => {
    const out = normalizeAddressesDeep({
      outer: { inner: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
    }) as { outer: { inner: string } }
    expect(out.outer.inner).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })
})
