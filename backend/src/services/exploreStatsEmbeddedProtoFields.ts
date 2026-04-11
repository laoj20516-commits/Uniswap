/**
 * Embeds uniswap.explore.v1.ExplorerStats fields beyond pool/token lists:
 * protocol TVL + volume series (shared with ProtocolStatsService), TopTokens buckets, recent TransactionStats.
 * Shapes match @uniswap/client-explore JSON before Message construction — no parallel API contract.
 */
import { ALL_NETWORKS_AGGREGATION_CHAINS } from '../constants/enabledChains.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import type { Chain } from '../types/chain.js'
import type { LocalTransactionDataSource } from '../types/dataSource.types.js'
import { getLocalTransactionsByChain } from '../graphql/services/localDataService.js'
import type { ProtocolStatsConfig } from './config/protocolStatsConfig.js'
import { getProtocolStats } from './protocolStatsService.js'
import type {
  ExploreStatsEmbeddedDailyProtocolTvl,
  ExploreStatsEmbeddedHistoricalProtocolVolume,
  ExploreStatsEmbeddedTopTokens,
  ExplorerStatsEmbeddedTransactionStat,
  LocalPoolData,
  LocalTokenData,
} from './exploreStatsService.types.js'

const DEFAULT_TOP_BUCKET_LIMIT = 20
const DEFAULT_TX_LIMIT = 50

function numericFromAmountField(field: LocalTokenData['volume1Day']): number {
  if (field == null) {
    return 0
  }
  if (typeof field === 'number') {
    return Number.isFinite(field) ? field : 0
  }
  if (typeof field === 'string') {
    const n = parseFloat(field)
    return Number.isFinite(n) ? n : 0
  }
  if (typeof field === 'object' && 'value' in field) {
    const v = (field as { value?: unknown }).value
    if (typeof v === 'number') {
      return Number.isFinite(v) ? v : 0
    }
    if (typeof v === 'string') {
      const n = parseFloat(v)
      return Number.isFinite(n) ? n : 0
    }
  }
  return 0
}

function sliceTopByVolume(
  tokens: LocalTokenData[],
  pick: (t: LocalTokenData) => number,
  limit: number
): LocalTokenData[] {
  const capped = Math.max(0, limit)
  return [...tokens].sort((a, b) => pick(b) - pick(a)).slice(0, capped)
}

export function buildTopTokensEmbedded(
  tokenStats: LocalTokenData[],
  limit: number = DEFAULT_TOP_BUCKET_LIMIT
): ExploreStatsEmbeddedTopTokens {
  return {
    hourly: sliceTopByVolume(tokenStats, (t) => numericFromAmountField(t.volume1Hour), limit),
    daily: sliceTopByVolume(tokenStats, (t) => numericFromAmountField(t.volume1Day), limit),
    weekly: sliceTopByVolume(tokenStats, (t) => numericFromAmountField(t.volume1Week), limit),
    monthly: sliceTopByVolume(tokenStats, (t) => numericFromAmountField(t.volume1Month), limit),
    yearly: sliceTopByVolume(tokenStats, (t) => numericFromAmountField(t.volume1Year), limit),
  }
}

export function collectTransactionsForExploreSnapshot(
  chainIdNorm: string,
  isAllNetworks: boolean
): LocalTransactionDataSource[] {
  if (isAllNetworks) {
    const seen = new Set<string>()
    const out: LocalTransactionDataSource[] = []
    for (const chain of ALL_NETWORKS_AGGREGATION_CHAINS) {
      for (const tx of getLocalTransactionsByChain(chain)) {
        const id = (tx.hash || tx.transactionHash || tx.id || '').toLowerCase()
        if (id) {
          if (seen.has(id)) {
            continue
          }
          seen.add(id)
        }
        out.push(tx)
      }
    }
    out.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
    return out
  }

  const n = Number.parseInt(chainIdNorm, 10)
  if (!Number.isFinite(n)) {
    return []
  }
  const chain = getChainFromChainId(n)
  if (!chain) {
    return []
  }
  const txs = getLocalTransactionsByChain(chain as Chain)
  txs.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  return txs
}

function chainLabel(chain: Chain | string | undefined, chainId?: number): string {
  if (typeof chain === 'string' && chain.length > 0) {
    return chain
  }
  if (chainId != null) {
    const c = getChainFromChainId(chainId)
    if (c) {
      return String(c)
    }
  }
  return ''
}

function tokenRowFromTxSide(
  token:
    | NonNullable<LocalTransactionDataSource['token0']>
    | NonNullable<LocalTransactionDataSource['tokenIn']>
    | undefined,
  chainStr: string
): Record<string, unknown> | undefined {
  if (!token || (!token.address && !token.symbol && !token.name)) {
    return undefined
  }
  const decimalsRaw = token.decimals
  const decimals =
    typeof decimalsRaw === 'number' && Number.isFinite(decimalsRaw)
      ? Math.max(0, Math.min(255, Math.floor(decimalsRaw)))
      : 0
  return {
    chain: chainStr,
    address: String(token.address ?? ''),
    symbol: String(token.symbol ?? ''),
    name: String(token.name ?? ''),
    decimals,
  }
}

export function mapLocalTransactionToEmbeddedTransactionStat(
  tx: LocalTransactionDataSource
): ExplorerStatsEmbeddedTransactionStat {
  const chainStr = chainLabel(tx.chain as Chain | string | undefined, tx.chainId)
  const hash = String(tx.hash || tx.transactionHash || tx.id || '')
  const ts = tx.timestamp != null && Number.isFinite(tx.timestamp) ? Math.floor(Number(tx.timestamp)) : 0
  const account = String(tx.account ?? tx.sender ?? tx.origin ?? tx.from ?? '')
  const token0Quantity = String(
    tx.token0Quantity ?? tx.amount0 ?? tx.amount0In ?? tx.amount0Out ?? ''
  )
  const token1Quantity = String(
    tx.token1Quantity ?? tx.amount1 ?? tx.amount1In ?? tx.amount1Out ?? ''
  )
  const type = String(tx.type ?? 'SWAP')
  const protocolVersion = String(tx.protocolVersion ?? tx.version ?? tx.protocol ?? 'V3')

  let usdVal: number | undefined
  if (tx.usdValue && typeof tx.usdValue === 'object' && 'value' in tx.usdValue) {
    const v = (tx.usdValue as { value?: unknown }).value
    if (typeof v === 'number') {
      usdVal = v
    } else if (typeof v === 'string') {
      usdVal = parseFloat(v)
    }
  } else if (tx.amountUSD != null) {
    usdVal = typeof tx.amountUSD === 'number' ? tx.amountUSD : parseFloat(String(tx.amountUSD))
  }
  const usdValue =
    usdVal != null && Number.isFinite(usdVal) ? { value: usdVal, currency: 'USD' as const } : undefined

  const token0 = tokenRowFromTxSide(tx.token0 ?? tx.tokenIn, chainStr)
  const token1 = tokenRowFromTxSide(tx.token1 ?? tx.tokenOut, chainStr)

  return {
    hash,
    chain: chainStr,
    timestamp: ts,
    account,
    token0Quantity,
    token1Quantity,
    type,
    protocolVersion,
    usdValue,
    token0,
    token1,
  }
}

export function buildEmbeddedTransactionStats(
  txs: LocalTransactionDataSource[],
  limit: number = DEFAULT_TX_LIMIT
): ExplorerStatsEmbeddedTransactionStat[] {
  const cap = Math.max(0, limit)
  return txs.slice(0, cap).map(mapLocalTransactionToEmbeddedTransactionStat)
}

export async function loadExplorerEmbeddedProtocolCharts(
  chainIdNorm: string,
  protocolConfig: ProtocolStatsConfig,
  /** Same pool array as `getExploreStats` already loaded for this request (avoids a second local pool read). */
  preloadedPools?: readonly LocalPoolData[]
): Promise<{
  dailyProtocolTvl: ExploreStatsEmbeddedDailyProtocolTvl
  historicalProtocolVolume: ExploreStatsEmbeddedHistoricalProtocolVolume
}> {
  const p = await getProtocolStats(chainIdNorm, protocolConfig, { preloadedPools })
  return {
    dailyProtocolTvl: {
      v2: p.dailyProtocolTvl.v2.map((x) => ({ timestamp: x.timestamp, value: x.value })),
      v3: p.dailyProtocolTvl.v3.map((x) => ({ timestamp: x.timestamp, value: x.value })),
      v4: p.dailyProtocolTvl.v4.map((x) => ({ timestamp: x.timestamp, value: x.value })),
    },
    historicalProtocolVolume: {
      Month: {
        v2: p.historicalProtocolVolume.Month.v2.map((x) => ({ timestamp: x.timestamp, value: x.value })),
        v3: p.historicalProtocolVolume.Month.v3.map((x) => ({ timestamp: x.timestamp, value: x.value })),
        v4: p.historicalProtocolVolume.Month.v4.map((x) => ({ timestamp: x.timestamp, value: x.value })),
      },
    },
  }
}

export { DEFAULT_TOP_BUCKET_LIMIT, DEFAULT_TX_LIMIT }
