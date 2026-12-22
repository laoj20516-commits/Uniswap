import { describe, expect, it } from '@jest/globals'
import type {
  PairPosition,
  PoolPosition,
  V4Position,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { PositionStatus, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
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

  it('should build V2 position with v2Pair oneof and Token messages', () => {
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
    })

    expect(position.chainId).toBe(1)
    expect(position.protocolVersion).toBe(ProtocolVersion.V2)
    expect(position.position.case).toBe('v2Pair')
    const v2 = position.position.value as PairPosition
    expect(v2.token0?.decimals).toBe(6)
    expect(v2.token1?.decimals).toBe(18)
    expect(v2.token0?.address).toBe('0xt0')
  })

  it('should build V3 position with v3Position oneof and fee tier', () => {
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
    })

    expect(position.position.case).toBe('v3Position')
    const p3 = position.position.value as PoolPosition
    expect(p3.feeTier).toBe('30')
    expect(p3.liquidity).toBe('0')
    expect(p3.currentPrice).toBe('0')
    expect(p3.amount0).toBe('0')
  })

  it('should leave V3 fee tier empty string when fee tier is invalid', () => {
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
    })

    const p3 = position.position.value as PoolPosition
    expect(p3.feeTier).toBe('')
  })

  it('should build V4 position with v4Position oneof', () => {
    const position = buildV4PositionProto({
      chainId: 1,
      owner: '0xowner',
      tokenId: '9',
    })

    expect(position.position.case).toBe('v4Position')
    const v4 = position.position.value as V4Position
    expect(v4.poolPosition?.tokenId).toBe('9')
    expect(v4.poolPosition?.owner).toBe('0xowner')
  })

  it('should build full V4 PoolPosition fields for parseRestPosition', () => {
    const position = buildV4PositionProto({
      chainId: 1,
      owner: '0xowner',
      tokenId: '42',
      tickLower: '-887220',
      tickUpper: '887220',
      liquidity: '1000',
      feeTier: '3000',
      tickSpacing: '60',
      poolId: '0x' + 'ab'.repeat(32),
      currentTick: '-200000',
      currentPrice: '12345',
      currentLiquidity: '999',
      amount0: '1',
      amount1: '2',
      token0: {
        id: '0x0000000000000000000000000000000000000000',
        symbol: 'ETH',
        name: 'Ether',
        decimals: 18,
        isNative: true,
      },
      token1: {
        id: '0xdac17f958d2ee523a2206206994597c13d831ec7',
        symbol: 'USDT',
        name: 'Tether USD',
        decimals: 6,
      },
      hooksAddress: '0x0000000000000000000000000000000000000000',
    })

    expect(position.protocolVersion).toBe(ProtocolVersion.V4)
    expect(position.status).toBe(PositionStatus.IN_RANGE)
    const v4 = position.position.value as V4Position
    expect(v4.poolPosition?.feeTier).toBe('3000')
    expect(v4.poolPosition?.tickSpacing).toBe('60')
    expect(v4.poolPosition?.token0?.isNative).toBe(true)
    expect(v4.poolPosition?.token1?.decimals).toBe(6)
    expect(v4.hooks[0]?.address).toBe('0x0000000000000000000000000000000000000000')
  })
})
