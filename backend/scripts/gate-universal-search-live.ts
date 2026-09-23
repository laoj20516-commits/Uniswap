/**
 * Pre-flight gate for Universal Search live-backend Playwright job.
 *
 * Scope: stack health + production-shaped `SearchTokensWeb` (uni/eth) over HTTP.
 * Out of scope: TDP Token resolver, pool txs, charts (isolated in live E2E spec).
 */
import { print } from 'graphql'
import { CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time.js'
import { GQL_MAINNET_CHAINS } from '../src/constants/enabledChains.js'
import { PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT } from '../src/graphql/queries/playwrightSearchWarmupQueries.js'
import { TokenStandard } from '../src/types/graphql.js'

/** Queries exercised by UniversalSearch live + stub E2E specs. */
export const UNIVERSAL_SEARCH_LIVE_GATE_QUERIES = ['uni', 'eth'] as const

type GateSearchToken = {
  chain?: string
  symbol?: string
  standard?: string
  address?: string | null
}

/** Production contract: mainnet native ETH in SearchTokensWeb wire JSON (address null + standard NATIVE). */
function assertMainnetNativeEthSearchContract(
  searchQuery: string,
  parsed: { data?: { searchTokens?: GateSearchToken[] } },
): void {
  if (searchQuery !== 'eth') {
    return
  }
  const nativeEth = parsed.data?.searchTokens?.find(
    (token) =>
      token.chain === 'ETHEREUM' &&
      token.symbol === 'ETH' &&
      token.standard === TokenStandard.Native &&
      (token.address == null || token.address === TokenStandard.Native),
  )
  if (!nativeEth) {
    const sample = (parsed.data?.searchTokens ?? []).slice(0, 6).map((token) => ({
      chain: token.chain,
      symbol: token.symbol,
      address: token.address,
      standard: token.standard,
    }))
    throw new Error(
      `[gate-universal-search-live] eth search missing mainnet native ETH (chain=ETHEREUM, symbol=ETH, standard=NATIVE, address=null); sample=${JSON.stringify(
        sample,
      )}`,
    )
  }
}

export type UniversalSearchLiveGateProbeResult = {
  searchQuery: string
  status: number
  ms: number
  tokenCount: number
  errors: string[]
}

export type UniversalSearchLiveGateResult = {
  backendOrigin: string
  slaMs: number
  probes: UniversalSearchLiveGateProbeResult[]
}

function resolveBackendOrigin(): string {
  const port = process.env.BACKEND_PORT || '4000'
  return (
    process.env.BENCH_GRAPHQL_ORIGIN ||
    process.env.BACKEND_ORIGIN ||
    `http://127.0.0.1:${port}`
  ).replace(/\/$/, '')
}

async function probeHttpOk(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let lastError: unknown
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(3000) })
      if (res.ok) {
        return
      }
      lastError = new Error(`GET ${url} → ${res.status}`)
    } catch (error) {
      lastError = error
    }
    await new Promise((resolve) => setTimeout(resolve, 400))
  }
  throw new Error(
    `[gate-universal-search-live] Backend probe failed for ${url}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  )
}

async function probeSearchTokensWeb(
  backendOrigin: string,
  searchQuery: string,
  slaMs: number,
): Promise<UniversalSearchLiveGateProbeResult> {
  const payload = {
    operationName: 'SearchTokensWeb',
    variables: {
      searchQuery,
      chains: GQL_MAINNET_CHAINS,
      tokenSearchV2Enabled: true,
    },
    query: print(PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT),
  }

  const start = Date.now()
  const res = await fetch(`${backendOrigin}/v1/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(slaMs),
  })
  const text = await res.text()
  const ms = Date.now() - start

  let parsed: {
    data?: { searchTokens?: GateSearchToken[] }
    errors?: Array<{ message?: string }>
  } = {}
  try {
    parsed = JSON.parse(text) as typeof parsed
  } catch {
    throw new Error(
      `[gate-universal-search-live] SearchTokensWeb(${searchQuery}) returned non-JSON (${res.status}, ${ms}ms)`,
    )
  }

  assertMainnetNativeEthSearchContract(searchQuery, parsed)

  const tokenCount = parsed.data?.searchTokens?.length ?? 0
  const errors =
    parsed.errors
      ?.map((entry) => entry.message)
      .filter((message): message is string => Boolean(message)) ?? []

  const result: UniversalSearchLiveGateProbeResult = {
    searchQuery,
    status: res.status,
    ms,
    tokenCount,
    errors,
  }

  if (!res.ok || errors.length > 0) {
    throw new Error(
      `[gate-universal-search-live] SearchTokensWeb(${searchQuery}) failed: ${JSON.stringify(
        result,
      )}`,
    )
  }
  if (tokenCount <= 0) {
    throw new Error(
      `[gate-universal-search-live] SearchTokensWeb(${searchQuery}) returned zero rows (${ms}ms)`,
    )
  }
  if (ms > slaMs) {
    throw new Error(
      `[gate-universal-search-live] SearchTokensWeb(${searchQuery}) exceeded SLA (${ms}ms > ${slaMs}ms)`,
    )
  }

  return result
}

/**
 * Assert backend is ready for Universal Search live E2E:
 * - GET /health + /health/explore
 * - POST SearchTokensWeb (uni + eth) with production document within ConnectRPC search SLA.
 */
export async function assertUniversalSearchLiveBackendGate(options?: {
  backendOrigin?: string
  slaMs?: number
  stackProbeMs?: number
}): Promise<UniversalSearchLiveGateResult> {
  const backendOrigin = (options?.backendOrigin ?? resolveBackendOrigin()).replace(/\/$/, '')
  const slaMs = options?.slaMs ?? CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS
  const stackProbeMs = options?.stackProbeMs ?? 15_000

  await probeHttpOk(`${backendOrigin}/health`, stackProbeMs)
  await probeHttpOk(`${backendOrigin}/health/explore`, stackProbeMs)

  const probes: UniversalSearchLiveGateProbeResult[] = []
  for (const searchQuery of UNIVERSAL_SEARCH_LIVE_GATE_QUERIES) {
    probes.push(await probeSearchTokensWeb(backendOrigin, searchQuery, slaMs))
  }

  return { backendOrigin, slaMs, probes }
}

const isDirectExecution = process.argv[1]?.includes('gate-universal-search-live')

if (isDirectExecution) {
  assertUniversalSearchLiveBackendGate()
    .then((result) => {
      console.log('[gate-universal-search-live] OK', JSON.stringify(result, null, 2))
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error))
      process.exit(1)
    })
}
