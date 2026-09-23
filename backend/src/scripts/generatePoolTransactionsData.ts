/**
 * Fetch pool-scoped transactions (swaps / mints / burns) from subgraph and merge into localTransactions.json.
 * Production-aligned local indexer loop: subgraph → JSON → consolidate → GraphQL local-first resolvers.
 *
 * Usage (from backend/):
 *   yarn generate:pool-transactions-data --chain-id=1 --pool-address=0x88e6... --limit=100
 */

import fs from 'fs'
import path from 'path'
import { pathToFileURL } from 'url'
import { createChainApolloClient, getChainId } from '../graphql/client.js'
import {
  GET_POOL_BURNS_QUERY,
  GET_POOL_MINTS_QUERY,
  GET_POOL_SWAPS_QUERY,
  GET_V2_PAIR_BURNS_QUERY,
  GET_V2_PAIR_MINTS_QUERY,
  GET_V2_PAIR_SWAPS_QUERY,
  GET_V4_POOL_SWAPS_QUERY,
} from '../graphql/queries/poolQueries.js'
import { ProtocolVersion, Currency } from '../types/graphql.js'
import type { Chain } from '../types/chain.js'
import type { LocalPoolDataSource, LocalTransactionDataSource } from '../types/dataSource.types.js'
import { getLocalPools } from '../graphql/services/localDataService.js'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { CHAIN_ID_TO_CHAIN } from '../constants/chainAddresses.js'
import { isNativeTokenAddress, getNativeAddress } from '../graphql/utils/validation.js'
import {
  buildPersistedLocalTransactionTokenLeg,
  normalizePersistedLocalTransactionTokenAddress,
} from '../graphql/services/localTransactionTokenAddress.js'
import {
  transformV2Burn,
  transformV2Mint,
  transformV2Swap,
  transformV3Burn,
  transformV3Mint,
  transformV3V4Swap,
  type SubgraphV2Burn,
  type SubgraphV2Mint,
  type SubgraphV2Swap,
  type SubgraphV3Burn,
  type SubgraphV3Mint,
  type SubgraphV3V4Swap,
} from '../graphql/services/transactionsService.js'
import { normalizeTimestampToUnix, getCurrentUnixTimestamp } from '../services/time-helpers/index.js'

const WEB_DATA_DIR = getBackendWebDir()
const OUTPUT_PATH = path.join(WEB_DATA_DIR, 'localTransactions.json')
const DEFAULT_LIMIT = 100

function parseArgs(argv: string[]): {
  limit: number
  dryRun: boolean
  chainId?: number
  poolAddress?: string
} {
  let limit = DEFAULT_LIMIT
  let dryRun = false
  let chainId: number | undefined
  let poolAddress: string | undefined
  for (const arg of argv) {
    if (arg.startsWith('--limit=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10)
      if (Number.isFinite(n) && n > 0) {
        limit = n
      }
    } else if (arg.startsWith('--chain-id=')) {
      const n = Number.parseInt(arg.split('=')[1] ?? '', 10)
      if (Number.isFinite(n) && n > 0) {
        chainId = n
      }
    } else if (arg.startsWith('--pool-address=')) {
      const addr = (arg.split('=')[1] ?? '').trim().toLowerCase()
      if (addr.length > 0) {
        poolAddress = addr
      }
    } else if (arg === '--dry-run') {
      dryRun = true
    }
  }
  return { limit, dryRun, chainId, poolAddress }
}

function poolLookupAddress(pool: LocalPoolDataSource): string | null {
  const version = String(pool.protocolVersion ?? '').toUpperCase()
  const raw =
    version === 'V4' ? (pool.poolId ?? pool.id ?? pool.address) : (pool.address ?? pool.id)
  if (!raw || typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim().toLowerCase()
  return trimmed.length > 0 ? trimmed : null
}

function chainFromPool(pool: LocalPoolDataSource): Chain | null {
  if (pool.chain && typeof pool.chain === 'string') {
    return pool.chain as Chain
  }
  const chainId = pool.chainId
  if (chainId == null) {
    return null
  }
  const n = typeof chainId === 'number' ? chainId : Number.parseInt(String(chainId), 10)
  if (!Number.isFinite(n)) {
    return null
  }
  return (CHAIN_ID_TO_CHAIN as Record<number, Chain>)[n] ?? null
}

function convertToLocalTransactionDataSource(
  poolTransaction: Record<string, unknown>,
  chain: Chain,
  chainId: number,
): LocalTransactionDataSource {
  const timestamp = normalizeTimestampToUnix(poolTransaction.timestamp as number) || getCurrentUnixTimestamp()
  const token0 = poolTransaction.token0 as { id?: string; address?: string; symbol?: string; name?: string; decimals?: number } | undefined
  const token1 = poolTransaction.token1 as { id?: string; address?: string; symbol?: string; name?: string; decimals?: number } | undefined
  const token0Address = token0?.address || token0?.id?.split(':')[1] || ''
  const token1Address = token1?.address || token1?.id?.split(':')[1] || ''
  const token0AfterNative =
    token0Address && isNativeTokenAddress(token0Address, chain) ? getNativeAddress(chain) : token0Address.toLowerCase()
  const token1AfterNative =
    token1Address && isNativeTokenAddress(token1Address, chain) ? getNativeAddress(chain) : token1Address.toLowerCase()
  const token0AddressNormalized = normalizePersistedLocalTransactionTokenAddress(chain, token0AfterNative, token0?.symbol)
  const token1AddressNormalized = normalizePersistedLocalTransactionTokenAddress(chain, token1AfterNative, token1?.symbol)
  const usdValueObj = poolTransaction.usdValue as { value?: number; currency?: string } | undefined

  const localTx: LocalTransactionDataSource = {
    id: String(poolTransaction.id ?? poolTransaction.hash ?? ''),
    hash: String(poolTransaction.hash ?? poolTransaction.id ?? ''),
    chain,
    chainId,
    protocolVersion: poolTransaction.protocolVersion as 'V2' | 'V3' | 'V4' | undefined,
    type:
      poolTransaction.type === 'Swap'
        ? 'SWAP'
        : poolTransaction.type === 'Add'
          ? 'MINT'
          : poolTransaction.type === 'Remove'
            ? 'BURN'
            : String(poolTransaction.type ?? 'SWAP'),
    timestamp,
    account: String(poolTransaction.account ?? poolTransaction.origin ?? poolTransaction.sender ?? ''),
    usdValue: usdValueObj
      ? {
          id: `${String(poolTransaction.id ?? 'tx')}_usdValue`,
          value: usdValueObj.value ?? 0,
          currency: Currency.Usd,
        }
      : undefined,
    amountUSD: usdValueObj?.value,
    token0: token0 ? buildPersistedLocalTransactionTokenLeg(chain, chainId, token0, token0AddressNormalized) : undefined,
    token1: token1 ? buildPersistedLocalTransactionTokenLeg(chain, chainId, token1, token1AddressNormalized) : undefined,
    token0Quantity: String(poolTransaction.token0Quantity ?? ''),
    token1Quantity: String(poolTransaction.token1Quantity ?? ''),
    __typename: 'PoolTransaction',
  }

  const pool = poolTransaction.pool as
    | { id?: string; token0?: { id?: string; address?: string }; token1?: { id?: string; address?: string } }
    | undefined
  if (pool) {
    const poolToken0Raw = pool.token0?.address ?? pool.token0?.id?.split(':')[1] ?? ''
    const poolToken1Raw = pool.token1?.address ?? pool.token1?.id?.split(':')[1] ?? ''
    const poolToken0Address = normalizePersistedLocalTransactionTokenAddress(chain, poolToken0Raw.toLowerCase(), token0?.symbol)
    const poolToken1Address = normalizePersistedLocalTransactionTokenAddress(chain, poolToken1Raw.toLowerCase(), token1?.symbol)

    localTx.pool = {
      id: pool.id ?? '',
      token0: pool.token0
        ? {
            id: poolToken0Address ? `${chainId}:${poolToken0Address}` : pool.token0.id ?? '',
            address: poolToken0Address || poolToken0Raw.toLowerCase(),
          }
        : undefined,
      token1: pool.token1
        ? {
            id: poolToken1Address ? `${chainId}:${poolToken1Address}` : pool.token1.id ?? '',
            address: poolToken1Address || poolToken1Raw.toLowerCase(),
          }
        : undefined,
    }
  }

  return localTx
}

function loadExisting(): LocalTransactionDataSource[] {
  if (!fs.existsSync(OUTPUT_PATH)) {
    return []
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(OUTPUT_PATH, 'utf-8')) as unknown
    if (Array.isArray(parsed)) {
      return parsed as LocalTransactionDataSource[]
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { data?: unknown }).data)) {
      return (parsed as { data: LocalTransactionDataSource[] }).data
    }
    return []
  } catch {
    return []
  }
}

async function fetchPoolTransactions(
  chain: Chain,
  chainId: number,
  protocolVersion: 'V2' | 'V3' | 'V4',
  poolId: string,
  limit: number,
  poolMeta: unknown,
): Promise<LocalTransactionDataSource[]> {
  const client = createChainApolloClient(
    chain,
    protocolVersion === 'V2'
      ? ProtocolVersion.V2
      : protocolVersion === 'V4'
        ? ProtocolVersion.V4
        : ProtocolVersion.V3,
  )
  const first = limit
  const transactions: LocalTransactionDataSource[] = []

  if (protocolVersion === 'V2') {
    const [swaps, mints, burns] = await Promise.all([
      client.query({ query: GET_V2_PAIR_SWAPS_QUERY, variables: { pairId: poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
      client.query({ query: GET_V2_PAIR_MINTS_QUERY, variables: { pairId: poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
      client.query({ query: GET_V2_PAIR_BURNS_QUERY, variables: { pairId: poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
    ])
    for (const swap of swaps.data?.swaps ?? []) {
      const tx = transformV2Swap({ ...swap, pair: poolMeta } as SubgraphV2Swap, chain)
      transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: swap.pair }, chain, chainId))
    }
    for (const mint of mints.data?.mints ?? []) {
      const tx = transformV2Mint({ ...mint, pair: poolMeta } as SubgraphV2Mint, chain)
      transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: mint.pair }, chain, chainId))
    }
    for (const burn of burns.data?.burns ?? []) {
      const tx = transformV2Burn({ ...burn, pair: poolMeta } as SubgraphV2Burn, chain)
      transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: burn.pair }, chain, chainId))
    }
    return transactions
  }

  if (protocolVersion === 'V4') {
    const swaps = await client.query({
      query: GET_V4_POOL_SWAPS_QUERY,
      variables: { poolId, first, skip: 0 },
      fetchPolicy: 'network-only',
    })
    for (const swap of swaps.data?.swaps ?? []) {
      const tx = transformV3V4Swap({ ...swap, pool: poolMeta } as SubgraphV3V4Swap, chain, ProtocolVersion.V4)
      transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: swap.pool ?? poolMeta }, chain, chainId))
    }
    return transactions
  }

  const [swaps, mints, burns] = await Promise.all([
    client.query({ query: GET_POOL_SWAPS_QUERY, variables: { poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
    client.query({ query: GET_POOL_MINTS_QUERY, variables: { poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
    client.query({ query: GET_POOL_BURNS_QUERY, variables: { poolId, first, skip: 0 }, fetchPolicy: 'network-only' }),
  ])
  for (const swap of swaps.data?.swaps ?? []) {
    const tx = transformV3V4Swap({ ...swap, pool: poolMeta } as SubgraphV3V4Swap, chain, ProtocolVersion.V3)
    transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: swap.pool ?? poolMeta }, chain, chainId))
  }
  for (const mint of mints.data?.mints ?? []) {
    const tx = transformV3Mint({ ...mint, pool: poolMeta } as SubgraphV3Mint, chain)
    transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: mint.pool ?? poolMeta }, chain, chainId))
  }
  for (const burn of burns.data?.burns ?? []) {
    const tx = transformV3Burn({ ...burn, pool: poolMeta } as SubgraphV3Burn, chain)
    transactions.push(convertToLocalTransactionDataSource({ ...tx, pool: burn.pool ?? poolMeta }, chain, chainId))
  }
  return transactions
}

export async function generatePoolTransactionsData(argv: string[] = process.argv.slice(2)): Promise<void> {
  const { limit, dryRun, chainId: chainIdFilter, poolAddress: poolAddressFilter } = parseArgs(argv)
  const pools = getLocalPools()
  const existing = loadExisting()

  const targets = pools
    .map((pool) => {
      const chain = chainFromPool(pool)
      const address = poolLookupAddress(pool)
      const version = String(pool.protocolVersion ?? '').toUpperCase()
      if (!chain || !address || (version !== 'V2' && version !== 'V3' && version !== 'V4')) {
        return null
      }
      const chainId = getChainId(chain)
      if (!chainId) {
        return null
      }
      if (chainIdFilter != null && chainId !== chainIdFilter) {
        return null
      }
      if (poolAddressFilter != null && address !== poolAddressFilter) {
        return null
      }
      return { pool, chain, chainId, address, version: version as 'V2' | 'V3' | 'V4' }
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)

  console.log(
    `generatePoolTransactionsData: ${targets.length} pool(s) (limit=${limit}, chainId=${chainIdFilter ?? 'all'}, dryRun=${dryRun})`,
  )

  const merged = new Map<string, LocalTransactionDataSource>()
  for (const tx of existing) {
    merged.set(`${tx.id}_${tx.chainId}`, tx)
  }

  let fetched = 0
  for (const target of targets) {
    try {
      const rows = await fetchPoolTransactions(
        target.chain,
        target.chainId,
        target.version,
        target.address,
        limit,
        target.pool,
      )
      for (const tx of rows) {
        merged.set(`${tx.id}_${tx.chainId}`, tx)
      }
      fetched += rows.length
      console.log(`  ✓ ${target.version} ${target.chain} ${target.address}: ${rows.length} transactions`)
    } catch (error) {
      console.error(
        `  ✗ ${target.version} ${target.chain} ${target.address}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  const output = Array.from(merged.values()).sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  console.log(`generatePoolTransactionsData: merged ${fetched} new row(s); total ${output.length} in ${OUTPUT_PATH}`)

  if (!dryRun) {
    fs.mkdirSync(WEB_DATA_DIR, { recursive: true })
    fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2))
  }
}

const isMain =
  process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href

if (isMain) {
  generatePoolTransactionsData().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
