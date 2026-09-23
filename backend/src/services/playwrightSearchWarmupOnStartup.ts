/**
 * Playwright E2E: warm legacy navbar SearchTokensWeb before first browser query.
 *
 * `start-backend-e2e.mjs` sets SKIP_CACHE_WARMUP (skips pre-listen GraphQL critical caches). Swap
 * warmup stays on by default (`DISABLE_SWAP_WARMUP=false`). Without this path the first
 * SearchTokensWeb hits cold local token merge + field resolvers and can exceed the frontend
 * 30s GraphQL budget (CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS).
 *
 * Also warms convert (skipped with SKIP_CACHE_WARMUP), Token / TokenProjects (diary
 * 20260809-131607 cold ~5–7s), QuickTokenBalancesWeb for the E2E wallet (diary
 * 20260811-100839 cold ~12s), and re-asserts tokenInfoFromRpc is loaded so first quote cannot
 * block the event loop on sync JSON parse.
 *
 * Call after HTTP listen (and ideally after tradingApiWarmup quote prices). Never block GraphQL
 * mount or `listen` — failures are soft (warn / continue), matching ExploreStats worker.
 */
import { execute, type ExecutionResult } from 'graphql'
import {
  PLAYWRIGHT_QUICK_TOKEN_BALANCES_WEB_DOCUMENT,
  PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT,
  PLAYWRIGHT_TOKEN_DOCUMENT,
  PLAYWRIGHT_TOKEN_PROJECTS_DOCUMENT,
} from '../graphql/queries/playwrightSearchWarmupQueries.js'
import { warmupLocalTokensCacheOnStartup } from '../graphql/services/localDataService.js'
import {
  warmupConvertCache,
  warmupCriticalQuotePriceCaches,
  warmupEmptyTokenProjectsQueryCache,
  warmupTokenMarketCache,
  warmupTokenProjectsQueryCache,
  warmupTokensQueryCache,
} from '../graphql/utils/cacheWarmup.js'
import { buildInternalGraphQLContext, getGraphQLSchema } from '../graphql/server.js'
import { ERC20_ADDRESSES, NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'
import { GQL_MAINNET_CHAINS } from '../constants/enabledChains.js'
import { Chain } from '../types/chain.js'
import type { ContractInput } from '../types/graphql.inputs.js'
import { getLogger } from '../utils/logger.js'
import { getCurrentTimestamp } from './time-helpers/index.js'
import { GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS } from 'utilities/src/time/time.js'
import { warmupTokenInfoFromRpcFile } from './tokenInfoFromRpcLoader.js'

/** Queries exercised by UniversalSearch E2E specs. */
const PLAYWRIGHT_SEARCH_WARMUP_QUERIES = ['uni', 'eth'] as const

/** Playwright Anvil test wallet — same as forkWarmup / anvilConnectRpcWarmup. */
const PLAYWRIGHT_E2E_WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'

/** Token() warm targets: native + swap / explore / limit hot path. */
const PLAYWRIGHT_TOKEN_WARMUP: ReadonlyArray<{ chain: Chain; address: string | null }> = [
  { chain: Chain.Ethereum, address: null },
  { chain: Chain.Ethereum, address: NATIVE_ADDRESS_FOR_TRADING_API },
  { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }, // USDC
  { chain: Chain.Ethereum, address: '0x1f9840a85d5af5bf1d1762f925bdaddc4201f984' }, // UNI
  { chain: Chain.Ethereum, address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' }, // WETH
]

function resolveSearchWarmupSlaMs(): number {
  const fromEnv = Number.parseInt(process.env.PLAYWRIGHT_SEARCH_WARMUP_SLA_MS ?? '', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  return Math.min(GRAPHQL_SUBGRAPH_QUERY_TIMEOUT_MS, 25_000)
}

function buildPlaywrightTokenProjectsContracts(): ContractInput[] {
  const mainnet = ERC20_ADDRESSES[Chain.Ethereum]
  if (!mainnet) {
    return []
  }
  const seen = new Set<string>()
  const contracts: ContractInput[] = []
  for (const address of Object.values(mainnet)) {
    if (typeof address !== 'string' || address.length === 0) {
      continue
    }
    const key = address.toLowerCase()
    if (seen.has(key)) {
      continue
    }
    seen.add(key)
    contracts.push({ chain: Chain.Ethereum, address })
  }
  return contracts
}

async function raceExecute(
  exec: Promise<ExecutionResult>,
  slaMs: number,
  label: string,
): Promise<ExecutionResult> {
  let timeoutId: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(`${label} warmup timed out after ${slaMs}ms`)), slaMs)
  })
  try {
    return await Promise.race([exec, timeout])
  } catch (error) {
    void exec.catch(() => undefined)
    throw error
  } finally {
    if (timeoutId !== undefined) {
      clearTimeout(timeoutId)
    }
  }
}

async function runSearchTokensWebWarmupQuery(searchQuery: string, slaMs: number): Promise<ExecutionResult> {
  const schema = getGraphQLSchema()
  const contextValue = await buildInternalGraphQLContext({ chain: Chain.Ethereum })
  const variableValues = {
    searchQuery,
    chains: GQL_MAINNET_CHAINS,
    tokenSearchV2Enabled: true,
  }

  const exec = Promise.resolve(
    execute({
      schema,
      document: PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT,
      contextValue,
      variableValues,
      rootValue: {},
      operationName: 'SearchTokensWeb',
    }),
  )

  return raceExecute(exec, slaMs, `SearchTokensWeb(query=${searchQuery})`)
}

async function runTokenProjectsWarmupQuery(contracts: ContractInput[], slaMs: number): Promise<ExecutionResult> {
  const schema = getGraphQLSchema()
  const contextValue = await buildInternalGraphQLContext({ chain: Chain.Ethereum })
  const exec = Promise.resolve(
    execute({
      schema,
      document: PLAYWRIGHT_TOKEN_PROJECTS_DOCUMENT,
      contextValue,
      variableValues: { contracts },
      rootValue: {},
      operationName: 'TokenProjects',
    }),
  )
  return raceExecute(exec, slaMs, `TokenProjects(n=${contracts.length})`)
}

async function runTokenWarmupQuery(
  chain: Chain,
  address: string | null,
  slaMs: number,
): Promise<ExecutionResult> {
  const schema = getGraphQLSchema()
  const contextValue = await buildInternalGraphQLContext({ chain })
  const exec = Promise.resolve(
    execute({
      schema,
      document: PLAYWRIGHT_TOKEN_DOCUMENT,
      contextValue,
      variableValues: { chain, address },
      rootValue: {},
      operationName: 'Token',
    }),
  )
  return raceExecute(exec, slaMs, `Token(chain=${chain},address=${address ?? 'native'})`)
}

async function runQuickTokenBalancesWebWarmupQuery(slaMs: number): Promise<ExecutionResult> {
  const schema = getGraphQLSchema()
  const contextValue = await buildInternalGraphQLContext({ chain: Chain.Ethereum })
  const exec = Promise.resolve(
    execute({
      schema,
      document: PLAYWRIGHT_QUICK_TOKEN_BALANCES_WEB_DOCUMENT,
      contextValue,
      variableValues: {
        ownerAddress: PLAYWRIGHT_E2E_WALLET,
        chains: GQL_MAINNET_CHAINS,
      },
      rootValue: {},
      operationName: 'QuickTokenBalancesWeb',
    }),
  )
  return raceExecute(exec, slaMs, 'QuickTokenBalancesWeb')
}

async function warmupPlaywrightQuickTokenBalancesPath(slaMs: number): Promise<void> {
  const startMs = getCurrentTimestamp()
  try {
    const result = await runQuickTokenBalancesWebWarmupQuery(slaMs)
    const portfolios = (result.data as { portfolios?: unknown[] } | null | undefined)?.portfolios
    const portfolioCount = Array.isArray(portfolios) ? portfolios.length : 0
    const errors =
      result.errors?.map((e) => e.message).filter((m): m is string => typeof m === 'string' && m.length > 0) ??
      undefined
    if (errors && errors.length > 0) {
      getLogger().warn('playwrightSearchWarmup: QuickTokenBalancesWeb returned GraphQL errors', { errors })
    }
    getLogger().info('playwrightSearchWarmup: QuickTokenBalancesWeb path ready', {
      portfolioCount,
      durationMs: getCurrentTimestamp() - startMs,
      slaMs,
    })
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: QuickTokenBalancesWeb warmup soft-failed', {
      error: error instanceof Error ? error.message : String(error),
      durationMs: getCurrentTimestamp() - startMs,
      slaMs,
    })
  }
}

async function warmupPlaywrightTokenProjectsPath(slaMs: number): Promise<void> {
  const contracts = buildPlaywrightTokenProjectsContracts()
  try {
    await warmupEmptyTokenProjectsQueryCache()
    if (contracts.length > 0) {
      await warmupTokenProjectsQueryCache(contracts)
      await warmupTokensQueryCache(contracts)
    }
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: tokenProjects layer cache failed (continuing)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  if (contracts.length === 0) {
    return
  }

  const queryStartMs = getCurrentTimestamp()
  try {
    const result = await runTokenProjectsWarmupQuery(contracts, slaMs)
    const projects = (result.data as { tokenProjects?: unknown[] } | null | undefined)?.tokenProjects
    const errors =
      result.errors?.map((e) => e.message).filter((m): m is string => typeof m === 'string' && m.length > 0) ??
      undefined
    if (errors && errors.length > 0) {
      getLogger().warn('playwrightSearchWarmup: TokenProjects returned GraphQL errors', { errors })
    }
    getLogger().info('playwrightSearchWarmup: TokenProjects path ready', {
      contractCount: contracts.length,
      projectCount: Array.isArray(projects) ? projects.length : 0,
      durationMs: getCurrentTimestamp() - queryStartMs,
    })
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: TokenProjects execute soft-failed', {
      error: error instanceof Error ? error.message : String(error),
      durationMs: getCurrentTimestamp() - queryStartMs,
    })
  }
}

async function warmupPlaywrightTokenPath(slaMs: number): Promise<void> {
  for (const { chain, address } of PLAYWRIGHT_TOKEN_WARMUP) {
    const queryStartMs = getCurrentTimestamp()
    try {
      const result = await runTokenWarmupQuery(chain, address, slaMs)
      const errors =
        result.errors?.map((e) => e.message).filter((m): m is string => typeof m === 'string' && m.length > 0) ??
        undefined
      if (errors && errors.length > 0) {
        getLogger().warn('playwrightSearchWarmup: Token returned GraphQL errors', {
          chain,
          address,
          errors,
        })
      }
      getLogger().debug('playwrightSearchWarmup: Token warmed', {
        chain,
        address,
        durationMs: getCurrentTimestamp() - queryStartMs,
      })
    } catch (error) {
      getLogger().warn('playwrightSearchWarmup: Token execute soft-failed', {
        chain,
        address,
        error: error instanceof Error ? error.message : String(error),
        durationMs: getCurrentTimestamp() - queryStartMs,
      })
    }
  }
}

/**
 * Merge local tokens, warm Token.market / quote price caches, then execute SearchTokensWeb
 * for E2E queries (uni/eth) in-process. Soft-fails per query; never throws to callers.
 * Safe to call multiple times; subsequent calls reuse hot caches.
 */
export async function warmupPlaywrightSearchGraphQLOnStartup(): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }

  const slaMs = resolveSearchWarmupSlaMs()
  const startMs = getCurrentTimestamp()
  const { tokenCount: tokenInfoFromRpcCount } = warmupTokenInfoFromRpcFile()
  const { tokenCount, durationMs: mergeMs } = warmupLocalTokensCacheOnStartup()

  try {
    await warmupCriticalQuotePriceCaches()
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: critical quote price caches failed (continuing)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await warmupConvertCache()
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: convert cache failed (continuing)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    await warmupTokenMarketCache(Chain.Ethereum)
  } catch (error) {
    getLogger().warn('playwrightSearchWarmup: Token.market cache failed (continuing)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  await warmupPlaywrightTokenProjectsPath(slaMs)
  await warmupPlaywrightTokenPath(slaMs)
  // Move cold QuickTokenBalancesWeb (~12s diary) off the first swap shell request.
  await warmupPlaywrightQuickTokenBalancesPath(slaMs)

  const results: Array<{
    searchQuery: string
    tokenCount: number
    durationMs: number
    errors?: string[]
    failed?: boolean
  }> = []

  for (const searchQuery of PLAYWRIGHT_SEARCH_WARMUP_QUERIES) {
    const queryStartMs = getCurrentTimestamp()
    try {
      const result = await runSearchTokensWebWarmupQuery(searchQuery, slaMs)
      const tokens = (result.data as { searchTokens?: unknown[] } | null | undefined)?.searchTokens
      const tokenCountForQuery = Array.isArray(tokens) ? tokens.length : 0
      const errors =
        result.errors?.map((e) => e.message).filter((m): m is string => typeof m === 'string' && m.length > 0) ??
        undefined

      if (errors && errors.length > 0) {
        getLogger().warn('playwrightSearchWarmup: SearchTokensWeb returned GraphQL errors', {
          searchQuery,
          errors,
        })
      }

      results.push({
        searchQuery,
        tokenCount: tokenCountForQuery,
        durationMs: getCurrentTimestamp() - queryStartMs,
        errors,
      })
    } catch (error) {
      getLogger().warn('playwrightSearchWarmup: SearchTokensWeb warmup query soft-failed', {
        searchQuery,
        error: error instanceof Error ? error.message : String(error),
        durationMs: getCurrentTimestamp() - queryStartMs,
      })
      results.push({
        searchQuery,
        tokenCount: 0,
        durationMs: getCurrentTimestamp() - queryStartMs,
        failed: true,
        errors: [error instanceof Error ? error.message : String(error)],
      })
    }
  }

  const anyFailed = results.some((r) => r.failed)
  const logPayload = {
    tokenInfoFromRpcCount,
    localTokenCount: tokenCount,
    localTokensMergeMs: mergeMs,
    queries: results,
    totalDurationMs: getCurrentTimestamp() - startMs,
    slaMs,
  }

  if (anyFailed) {
    getLogger().warn('playwrightSearchWarmup: SearchTokensWeb path finished with soft failures', logPayload)
  } else {
    getLogger().info('playwrightSearchWarmup: SearchTokensWeb path ready', logPayload)
  }
}
