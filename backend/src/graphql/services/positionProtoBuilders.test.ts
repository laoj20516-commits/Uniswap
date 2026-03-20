/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toEqual: (expected: any) => void
  toBeUndefined: () => void
}
declare const jest: {
  mock: (moduleName: string, factory: () => any) => void
}

jest.mock('@uniswap/client-pools/dist/pools/v1/types_pb.js', () => ({
  Position: class Position {},
  ProtocolVersion: {
    V2: 0,
    V3: 1,
    V4: 2,
  },
}))

import {
  buildV2PositionProto,
  buildV3PositionProto,
  buildV4PositionProto,
  normalizeFeeTier,
} from './positionProtoBuilders.js'

describe('positionProtoBuilders', () => {
  it('should normalize decimal fee tier into bps string', () => {
    expect(normalizeFeeTier(0.0005)).toBe('5')
  })

  it('should return undefined for invalid fee tier values', () => {
    expect(normalizeFeeTier('not-a-number')).toBeUndefined()
  })

  it('should build V2 position proto with numeric decimals and string timestamps', () => {
    const position = buildV2PositionProto({
      chainId: 1,
      owner: '0xowner',
      pairAddress: '0xpair',
      pair: {
        id: '0xpair',
        token0: { id: '0xt0', symbol: 'AAA', name: 'Token AAA', decimals: '6' },
        token1: { id: '0xt1', symbol: 'BBB', name: 'Token BBB', decimals: 18 },
        createdAtTimestamp: 123,
        createdAtBlockNumber: 456,
      },
    }) as any

    expect(position.chainId).toBe(1)
    expect(position.pairAddress).toBe('0xpair')
    expect(position.v2Position.pair.token0.decimals).toBe(6)
    expect(position.v2Position.pair.token1.decimals).toBe(18)
    expect(position.v2Position.pair.createdAtTimestamp).toBe('123')
    expect(position.v2Position.pair.createdAtBlockNumber).toBe('456')
  })

  it('should build V3 position proto with defaults and normalized fee tier', () => {
    const position = buildV3PositionProto({
      chainId: 1,
      owner: '0xowner',
      tokenId: '7',
      pool: {
        id: '0xpool',
        token0: { id: '0xt0', symbol: 'AAA', name: 'Token AAA', decimals: '6' },
        token1: { id: '0xt1', symbol: 'BBB', name: 'Token BBB', decimals: '18' },
        feeTier: 0.003,
      },
    }) as any

    expect(position.v3Position.pool.feeTier).toBe('30')
    expect(position.v3Position.pool.liquidity).toBe('0')
    expect(position.v3Position.pool.token0Price).toBe('0')
    expect(position.v3Position.pool.token1Price).toBe('0')
    expect(position.v3Position.depositedToken0).toBe('0')
  })

  it('should leave V3 fee tier undefined when fee tier is invalid', () => {
    const position = buildV3PositionProto({
      chainId: 1,
      owner: '0xowner',
      tokenId: '8',
      pool: {
        id: '0xpool',
        token0: { id: '0xt0', symbol: 'AAA', name: 'Token AAA', decimals: '6' },
        token1: { id: '0xt1', symbol: 'BBB', name: 'Token BBB', decimals: '18' },
        feeTier: 'bad-fee-tier',
      },
    }) as any

    expect(position.v3Position.pool.feeTier).toBeUndefined()
  })

  it('should build V4 position proto with owner as default origin', () => {
    const position = buildV4PositionProto({
      chainId: 1,
      owner: '0xowner',
      tokenId: '9',
    }) as any

    expect(position.v4Position.tokenId).toBe('9')
    expect(position.v4Position.owner).toBe('0xowner')
    expect(position.v4Position.origin).toBe('0xowner')
    expect(position.v4Position.createdAtTimestamp).toBeUndefined()
  })
})
