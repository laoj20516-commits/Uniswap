import {
  Hook,
  PairPosition,
  PoolPosition,
  Position,
  PositionStatus,
  ProtocolVersion,
  Token,
  V4Position,
} from '@uniswap/client-pools/dist/pools/v1/types_pb.js'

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

type V4TokenBuildInput = {
  id: string
  symbol?: string | null
  name?: string | null
  decimals?: string | number | null
  isNative?: boolean
}

type V4PositionBuildInput = {
  chainId: number
  owner: string
  tokenId: string
  origin?: string | null
  createdAtTimestamp?: string | number | null
  /** Full PoolPosition fields — required for `parseRestPosition` (Create→list→detail). */
  tickLower?: string
  tickUpper?: string
  liquidity?: string | null
  feeTier?: string | number | null
  tickSpacing?: string | number | null
  poolId?: string
  currentTick?: string | number | null
  currentPrice?: string | null
  currentLiquidity?: string | null
  amount0?: string | null
  amount1?: string | null
  token0UncollectedFees?: string | null
  token1UncollectedFees?: string | null
  totalLiquidityUsd?: string | null
  token0?: V4TokenBuildInput
  token1?: V4TokenBuildInput
  hooksAddress?: string | null
  status?: PositionStatus
}

function parseTokenDecimals(decimals: string | number | null | undefined): number {
  return typeof decimals === 'string' ? parseInt(decimals, 10) : decimals || 18
}

export function normalizeFeeTier(feeTier: string | number | null | undefined): string | undefined {
  if (!feeTier) {
    return undefined
  }
  const value = typeof feeTier === 'number' ? feeTier : parseFloat(String(feeTier))
  if (isNaN(value)) {
    return undefined
  }
  if (value < 1) {
    const result = value * 10000
    return isNaN(result) ? undefined : String(Math.round(result))
  }
  return String(Math.round(value))
}

function buildToken(chainId: number, t: ProtoTokenInput): Token {
  return new Token({
    chainId,
    address: t.id,
    symbol: t.symbol || '',
    name: t.name || '',
    decimals: parseTokenDecimals(t.decimals),
  })
}

/**
 * V2：使用官方 `Position.position` oneof 的 `v2Pair`（PairPosition），不再写入非 schema 的 `v2Position`。
 * `owner` / `pairAddress` 由 Connect GetPosition 路由在 `toJson` 后按请求补全（见 routes/connectrpc/index.ts）。
 */
export function buildV2PositionProto(input: V2PositionBuildInput): Position {
  const v2Pair = new PairPosition({
    token0: buildToken(input.chainId, input.pair.token0),
    token1: buildToken(input.chainId, input.pair.token1),
    reserve0: input.pair.reserve0 || '0',
    reserve1: input.pair.reserve1 || '0',
    totalSupply: input.pair.totalSupply || '0',
    liquidity: input.pair.reserve0 || '0',
  })

  return new Position({
    chainId: input.chainId,
    protocolVersion: ProtocolVersion.V2,
    position: { case: 'v2Pair', value: v2Pair },
  })
}

export function buildV3PositionProto(input: V3PositionBuildInput): Position {
  const feeTier = normalizeFeeTier(input.pool.feeTier) ?? ''
  const poolPosition = new PoolPosition({
    tokenId: input.tokenId,
    tickLower: input.tickLower ?? '',
    tickUpper: input.tickUpper ?? '',
    liquidity: input.liquidity || '0',
    token0: buildToken(input.chainId, input.pool.token0),
    token1: buildToken(input.chainId, input.pool.token1),
    feeTier,
    currentTick: input.pool.tick != null ? String(input.pool.tick) : '',
    currentPrice: input.pool.token0Price || input.pool.token1Price || '0',
    poolId: input.pool.id,
    owner: input.owner,
    amount0: input.depositedToken0 || '0',
    amount1: input.depositedToken1 || '0',
    token0UncollectedFees: input.collectedFeesToken0 || '0',
    token1UncollectedFees: input.collectedFeesToken1 || '0',
    totalLiquidityUsd: input.pool.totalValueLockedUSD || '0',
    currentLiquidity: input.pool.liquidity || '0',
  })

  return new Position({
    chainId: input.chainId,
    protocolVersion: ProtocolVersion.V3,
    position: { case: 'v3Position', value: poolPosition },
  })
}

function resolveV4PositionStatus(
  status: PositionStatus | undefined,
  currentTick: string | number | null | undefined,
  tickLower: string | undefined,
  tickUpper: string | undefined,
  liquidity: string | null | undefined,
): PositionStatus {
  if (status != null && status !== PositionStatus.UNSPECIFIED) {
    return status
  }
  if (!liquidity || liquidity === '0') {
    return PositionStatus.CLOSED
  }
  if (currentTick == null || tickLower == null || tickUpper == null) {
    return PositionStatus.UNSPECIFIED
  }
  const tick = Number(currentTick)
  const lower = Number(tickLower)
  const upper = Number(tickUpper)
  if (!Number.isFinite(tick) || !Number.isFinite(lower) || !Number.isFinite(upper)) {
    return PositionStatus.UNSPECIFIED
  }
  return tick >= lower && tick < upper ? PositionStatus.IN_RANGE : PositionStatus.OUT_OF_RANGE
}

export function buildV4PositionProto(input: V4PositionBuildInput): Position {
  const feeTier =
    normalizeFeeTier(input.feeTier) ?? (input.feeTier != null ? String(input.feeTier) : '')
  const tickSpacing =
    input.tickSpacing != null && String(input.tickSpacing).length > 0
      ? String(input.tickSpacing)
      : ''
  const poolPosition = new PoolPosition({
    tokenId: input.tokenId,
    owner: input.owner,
    tickLower: input.tickLower ?? '',
    tickUpper: input.tickUpper ?? '',
    liquidity: input.liquidity || '0',
    feeTier,
    tickSpacing,
    currentTick: input.currentTick != null ? String(input.currentTick) : '',
    currentPrice: input.currentPrice || '0',
    currentLiquidity: input.currentLiquidity || '0',
    amount0: input.amount0 || '0',
    amount1: input.amount1 || '0',
    token0UncollectedFees: input.token0UncollectedFees || '0',
    token1UncollectedFees: input.token1UncollectedFees || '0',
    totalLiquidityUsd: input.totalLiquidityUsd || '0',
    poolId: input.poolId || '',
    ...(input.token0
      ? {
          token0: (() => {
            const t = buildToken(input.chainId, input.token0)
            t.isNative = Boolean(input.token0.isNative)
            return t
          })(),
        }
      : {}),
    ...(input.token1
      ? {
          token1: (() => {
            const t = buildToken(input.chainId, input.token1)
            t.isNative = Boolean(input.token1.isNative)
            return t
          })(),
        }
      : {}),
  })
  const hooksAddress = (input.hooksAddress || '').trim().toLowerCase()
  const v4 = new V4Position({
    poolPosition,
    hooks: hooksAddress ? [new Hook({ address: hooksAddress })] : [],
  })

  return new Position({
    chainId: input.chainId,
    protocolVersion: ProtocolVersion.V4,
    status: resolveV4PositionStatus(
      input.status,
      input.currentTick,
      input.tickLower,
      input.tickUpper,
      input.liquidity,
    ),
    position: { case: 'v4Position', value: v4 },
  })
}
