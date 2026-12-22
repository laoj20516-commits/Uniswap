import { Currency, CurrencyAmount, Token, TradeType } from '@laotl5342/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool } from '@laotl5342/v3-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'
import { MixedRouteTrade } from '../entities/mixedRoute/trade.js'
import type { IRouteProvider } from '../alphaRouter.js'

/** Local adjacency graph pools: V2 pairs, V3 pools, and V4 pools (mixed routes). */
export type LocalGraphPool = Pair | Pool | V4Pool

type TokenAddress = string

type MaybePromise<T> = T | Promise<T>

export interface LocalGraphRouteProviderConfig {
  chainId?: number
  pools?: readonly LocalGraphPool[]
  getPools?: () => MaybePromise<readonly LocalGraphPool[]>
  maxHops?: number
  maxNumResults?: number
  maxVisitedTokens?: number
  maxCandidatePools?: number
  poolFilter?: (pool: LocalGraphPool) => boolean
}

type ScoredPool = {
  pool: LocalGraphPool
  score: number
}

const DEFAULT_MAX_HOPS = 3
const DEFAULT_MAX_NUM_RESULTS = 3
const DEFAULT_MAX_VISITED_TOKENS = 256
const DEFAULT_MAX_CANDIDATE_POOLS = 256

export class LocalGraphRouteProvider implements IRouteProvider {
  private readonly chainId?: number
  private readonly maxHops: number
  private readonly maxNumResults: number
  private readonly maxVisitedTokens: number
  private readonly maxCandidatePools: number
  private readonly poolFilter?: (pool: LocalGraphPool) => boolean
  private readonly getPoolsFromSource: () => Promise<readonly LocalGraphPool[]>

  constructor(config: LocalGraphRouteProviderConfig) {
    if (!config.pools && !config.getPools) {
      throw new Error('LocalGraphRouteProvider requires pools or getPools')
    }

    this.chainId = config.chainId
    this.maxHops = Math.max(1, Math.floor(config.maxHops ?? DEFAULT_MAX_HOPS))
    this.maxNumResults = Math.max(1, Math.floor(config.maxNumResults ?? DEFAULT_MAX_NUM_RESULTS))
    this.maxVisitedTokens = Math.max(1, Math.floor(config.maxVisitedTokens ?? DEFAULT_MAX_VISITED_TOKENS))
    this.maxCandidatePools = Math.max(1, Math.floor(config.maxCandidatePools ?? DEFAULT_MAX_CANDIDATE_POOLS))
    this.poolFilter = config.poolFilter
    this.getPoolsFromSource = async () => config.getPools?.() ?? config.pools ?? []
  }

  async getRoute(
    amount: CurrencyAmount<Currency>,
    quoteCurrency: Currency,
    tradeType: TradeType
  ): Promise<MixedRouteTrade<Currency, Currency, TradeType> | null> {
    const inputCurrency = tradeType === TradeType.EXACT_INPUT ? amount.currency : quoteCurrency
    const outputCurrency = tradeType === TradeType.EXACT_INPUT ? quoteCurrency : amount.currency
    const inputToken = toWrappedToken(inputCurrency)
    const outputToken = toWrappedToken(outputCurrency)
    const chainId = this.resolveChainId(inputToken, outputToken)
    const pools = await this.getPoolsForChain(chainId)
    if (pools.length === 0) return null

    const candidatePools = this.collectCandidatePools(pools, inputToken, outputToken)
    if (candidatePools.length === 0) return null

    const trades = tradeType === TradeType.EXACT_INPUT
      ? await MixedRouteTrade.bestTradeExactIn(
        candidatePools,
        amount,
        outputCurrency,
        {
          maxHops: this.maxHops,
          maxNumResults: this.maxNumResults,
        }
      )
      : await MixedRouteTrade.bestTradeExactOut(
        candidatePools,
        inputCurrency,
        amount,
        {
          maxHops: this.maxHops,
          maxNumResults: this.maxNumResults,
        }
      )

    return trades[0] ?? null
  }

  private async getPoolsForChain(chainId: number): Promise<LocalGraphPool[]> {
    const pools = await this.getPoolsFromSource()
    const filtered: LocalGraphPool[] = []

    for (const pool of pools) {
      if (pool.chainId !== chainId) continue
      if (this.poolFilter && !this.poolFilter(pool)) continue
      filtered.push(pool)
    }

    return dedupePools(filtered)
  }

  private resolveChainId(inputToken: Token, outputToken: Token): number {
    if (inputToken.chainId !== outputToken.chainId) {
      throw new Error('LocalGraphRouteProvider requires input/output on the same chain')
    }

    if (this.chainId !== undefined && this.chainId !== inputToken.chainId) {
      throw new Error(`LocalGraphRouteProvider chainId mismatch: expected ${this.chainId}, got ${inputToken.chainId}`)
    }

    return this.chainId ?? inputToken.chainId
  }

  private collectCandidatePools(
    pools: readonly LocalGraphPool[],
    inputToken: Token,
    outputToken: Token
  ): LocalGraphPool[] {
    const adjacency = buildAdjacency(pools)
    const inputAddress = normalizeAddress(inputToken.address)
    const outputAddress = normalizeAddress(outputToken.address)

    const fromInput = bfsDepths(inputAddress, adjacency, this.maxHops, this.maxVisitedTokens)
    if (!fromInput.has(outputAddress)) {
      return []
    }

    const fromOutput = bfsDepths(outputAddress, adjacency, this.maxHops, this.maxVisitedTokens)
    const scored: ScoredPool[] = []

    for (const pool of pools) {
      const token0Address = normalizeAddress(poolTokenAddress(pool.token0))
      const token1Address = normalizeAddress(poolTokenAddress(pool.token1))
      const forward = scoreEdge(token0Address, token1Address, fromInput, fromOutput)
      const reverse = scoreEdge(token1Address, token0Address, fromInput, fromOutput)
      const bestScore = Math.min(forward, reverse)

      if (Number.isFinite(bestScore) && bestScore <= this.maxHops) {
        scored.push({ pool, score: bestScore })
      }
    }

    scored.sort((a, b) => a.score - b.score)
    return scored.slice(0, this.maxCandidatePools).map(({ pool }) => pool)
  }
}

function bfsDepths(
  start: TokenAddress,
  adjacency: Map<TokenAddress, Set<TokenAddress>>,
  maxHops: number,
  maxVisitedTokens: number
): Map<TokenAddress, number> {
  const depths = new Map<TokenAddress, number>([[start, 0]])
  const queue: TokenAddress[] = [start]

  while (queue.length > 0) {
    const current = queue.shift()
    if (!current) continue

    const currentDepth = depths.get(current)
    if (currentDepth === undefined || currentDepth >= maxHops) {
      continue
    }

    const neighbors = adjacency.get(current)
    if (!neighbors) continue

    for (const next of neighbors) {
      const nextDepth = currentDepth + 1
      if (nextDepth > maxHops) continue

      const knownDepth = depths.get(next)
      if (knownDepth !== undefined && knownDepth <= nextDepth) continue

      depths.set(next, nextDepth)
      if (depths.size >= maxVisitedTokens) {
        return depths
      }
      queue.push(next)
    }
  }

  return depths
}

function poolTokenAddress(token: Currency | Token): string {
  return token.wrapped.address
}

function buildAdjacency(pools: readonly LocalGraphPool[]): Map<TokenAddress, Set<TokenAddress>> {
  const adjacency = new Map<TokenAddress, Set<TokenAddress>>()

  for (const pool of pools) {
    const token0Address = normalizeAddress(poolTokenAddress(pool.token0))
    const token1Address = normalizeAddress(poolTokenAddress(pool.token1))

    const token0Neighbors = adjacency.get(token0Address) ?? new Set<TokenAddress>()
    token0Neighbors.add(token1Address)
    adjacency.set(token0Address, token0Neighbors)

    const token1Neighbors = adjacency.get(token1Address) ?? new Set<TokenAddress>()
    token1Neighbors.add(token0Address)
    adjacency.set(token1Address, token1Neighbors)
  }

  return adjacency
}

function scoreEdge(
  fromAddress: TokenAddress,
  toAddress: TokenAddress,
  fromInput: Map<TokenAddress, number>,
  fromOutput: Map<TokenAddress, number>
): number {
  const distanceFromInput = fromInput.get(fromAddress)
  const distanceToOutput = fromOutput.get(toAddress)
  if (distanceFromInput === undefined || distanceToOutput === undefined) {
    return Number.POSITIVE_INFINITY
  }
  return distanceFromInput + 1 + distanceToOutput
}

function dedupePools(pools: readonly LocalGraphPool[]): LocalGraphPool[] {
  const seen = new Set<string>()
  const deduped: LocalGraphPool[] = []

  for (const pool of pools) {
    const key = poolKey(pool)
    if (seen.has(key)) continue
    seen.add(key)
    deduped.push(pool)
  }

  return deduped
}

function poolKey(pool: LocalGraphPool): string {
  if (pool instanceof V4Pool) {
    return `v4:${pool.poolId}`
  }
  if (pool instanceof Pool) {
    return `v3:${Pool.getAddress(pool.token0, pool.token1, pool.fee)}`
  }
  return `v2:${Pair.getAddress(pool.token0, pool.token1)}`
}

function normalizeAddress(address: string): TokenAddress {
  return address.toLowerCase()
}

function toWrappedToken(currency: Currency): Token {
  return currency.wrapped
}
