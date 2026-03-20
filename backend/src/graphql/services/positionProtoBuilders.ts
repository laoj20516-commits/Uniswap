import { Position, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'

type ProtoTokenInput = {
  id: string
  symbol?: string | null
  name?: string | null
  decimals?: string | number | null
}

type ProtoV2PairInput = {
  id: string
  token0: ProtoTokenInput
  token1: ProtoTokenInput
  reserve0?: string | null
  reserve1?: string | null
  reserveUSD?: string | null
  reserveETH?: string | null
  totalSupply?: string | null
  createdAtTimestamp?: string | number | null
  createdAtBlockNumber?: string | number | null
}

type ProtoV3PoolInput = {
  id: string
  token0: ProtoTokenInput
  token1: ProtoTokenInput
  feeTier?: string | number | null
  liquidity?: string | null
  sqrtPrice?: string | null
  tick?: string | number | null
  token0Price?: string | null
  token1Price?: string | null
  totalValueLockedToken0?: string | null
  totalValueLockedToken1?: string | null
  totalValueLockedUSD?: string | null
}

type V2PositionBuildInput = {
  chainId: number
  owner: string
  pairAddress: string
  pair: ProtoV2PairInput
}

type V3PositionBuildInput = {
  chainId: number
  owner: string
  tokenId: string
  pool: ProtoV3PoolInput
  tickLower?: string
  tickUpper?: string
  liquidity?: string | null
  depositedToken0?: string | null
  depositedToken1?: string | null
  withdrawnToken0?: string | null
  withdrawnToken1?: string | null
  collectedFeesToken0?: string | null
  collectedFeesToken1?: string | null
}

type V4PositionBuildInput = {
  chainId: number
  owner: string
  tokenId: string
  origin?: string | null
  createdAtTimestamp?: string | number | null
}

function parseTokenDecimals(decimals: string | number | null | undefined): number {
  return typeof decimals === 'string' ? parseInt(decimals, 10) : decimals || 18
}

export function normalizeFeeTier(feeTier: string | number | null | undefined): string | undefined {
  if (!feeTier) return undefined
  const value = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(value)) return undefined
  if (value < 1) {
    const result = value * 10000
    return isNaN(result) ? undefined : String(Math.round(result))
  }
  return String(Math.round(value))
}

export function buildV2PositionProto(input: V2PositionBuildInput): Position {
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = input.chainId
  positionAny.protocolVersion = ProtocolVersion.V2
  positionAny.owner = input.owner
  positionAny.pairAddress = input.pairAddress
  positionAny.v2Position = {
    pair: {
      id: input.pair.id,
      token0: {
        id: input.pair.token0.id,
        symbol: input.pair.token0.symbol || '',
        name: input.pair.token0.name || '',
        decimals: parseTokenDecimals(input.pair.token0.decimals),
      },
      token1: {
        id: input.pair.token1.id,
        symbol: input.pair.token1.symbol || '',
        name: input.pair.token1.name || '',
        decimals: parseTokenDecimals(input.pair.token1.decimals),
      },
      reserve0: input.pair.reserve0 || '0',
      reserve1: input.pair.reserve1 || '0',
      reserveUSD: input.pair.reserveUSD || '0',
      reserveETH: input.pair.reserveETH || '0',
      totalSupply: input.pair.totalSupply || '0',
      createdAtTimestamp: input.pair.createdAtTimestamp ? String(input.pair.createdAtTimestamp) : undefined,
      createdAtBlockNumber: input.pair.createdAtBlockNumber ? String(input.pair.createdAtBlockNumber) : undefined,
    },
  }
  return position
}

export function buildV3PositionProto(input: V3PositionBuildInput): Position {
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = input.chainId
  positionAny.protocolVersion = ProtocolVersion.V3
  positionAny.owner = input.owner
  positionAny.tokenId = input.tokenId
  positionAny.v3Position = {
    tokenId: input.tokenId,
    pool: {
      id: input.pool.id,
      token0: {
        id: input.pool.token0.id,
        symbol: input.pool.token0.symbol || '',
        name: input.pool.token0.name || '',
        decimals: parseTokenDecimals(input.pool.token0.decimals),
      },
      token1: {
        id: input.pool.token1.id,
        symbol: input.pool.token1.symbol || '',
        name: input.pool.token1.name || '',
        decimals: parseTokenDecimals(input.pool.token1.decimals),
      },
      feeTier: normalizeFeeTier(input.pool.feeTier),
      liquidity: input.pool.liquidity || '0',
      sqrtPrice: input.pool.sqrtPrice || '0',
      tick: input.pool.tick ? String(input.pool.tick) : undefined,
      token0Price: input.pool.token0Price || '0',
      token1Price: input.pool.token1Price || '0',
      totalValueLockedToken0: input.pool.totalValueLockedToken0 || '0',
      totalValueLockedToken1: input.pool.totalValueLockedToken1 || '0',
      totalValueLockedUSD: input.pool.totalValueLockedUSD || '0',
    },
    tickLower: input.tickLower,
    tickUpper: input.tickUpper,
    liquidity: input.liquidity || '0',
    depositedToken0: input.depositedToken0 || '0',
    depositedToken1: input.depositedToken1 || '0',
    withdrawnToken0: input.withdrawnToken0 || '0',
    withdrawnToken1: input.withdrawnToken1 || '0',
    collectedFeesToken0: input.collectedFeesToken0 || '0',
    collectedFeesToken1: input.collectedFeesToken1 || '0',
  }
  return position
}

export function buildV4PositionProto(input: V4PositionBuildInput): Position {
  const position = new Position()
  const positionAny = position as unknown as Record<string, unknown>
  positionAny.chainId = input.chainId
  positionAny.protocolVersion = ProtocolVersion.V4
  positionAny.owner = input.owner
  positionAny.tokenId = input.tokenId
  positionAny.v4Position = {
    tokenId: input.tokenId,
    owner: input.owner,
    origin: input.origin || input.owner,
    createdAtTimestamp: input.createdAtTimestamp ? String(input.createdAtTimestamp) : undefined,
  }
  return position
}
