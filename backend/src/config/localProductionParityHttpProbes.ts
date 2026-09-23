/**
 * HTTP probes for `verify-local-production-parity` — validates production route mounts
 * on a running backend (`tsx src/index.ts` / `yarn dev`), not the thin Jest test app.
 *
 * @see backend/scripts/verify-local-production-parity.ts
 */
import { getBackendGraphQLHttpPath } from '../graphql/graphqlHttpPath.js'

export type HttpFetchResult = {
  ok: boolean
  status: number
  body: unknown
}

export type HttpProbeResult = HttpFetchResult & {
  label: string
  passed: boolean
  detail?: string
}

export type ParityHttpProbeSummary = {
  ok: boolean
  probes: HttpProbeResult[]
  failures: string[]
}

export async function fetchJson(url: string, init?: RequestInit): Promise<HttpFetchResult> {
  try {
    const res = await fetch(url, init)
    const text = await res.text()
    let body: unknown = text
    try {
      body = JSON.parse(text)
    } catch {
      /* plain text */
    }
    return { ok: res.ok, status: res.status, body }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: error instanceof Error ? error.message : String(error),
    }
  }
}

function hasErrorCode(body: unknown, code: string): boolean {
  return (
    body != null &&
    typeof body === 'object' &&
    'errorCode' in body &&
    (body as { errorCode?: unknown }).errorCode === code
  )
}

/** Route mounted when validation returns 400 + RequestValidationError (not bare 404). */
export function isTradingApiQuoteRouteMounted(status: number, body: unknown): boolean {
  if (status === 404) {
    return false
  }
  if (status === 400 && hasErrorCode(body, 'RequestValidationError')) {
    return true
  }
  if (status === 200 && body != null && typeof body === 'object') {
    return 'routing' in body || 'quote' in body
  }
  if (body != null && typeof body === 'object' && 'errorCode' in body) {
    return true
  }
  return false
}

/** Gas service mounted when invalid body → 400, not 404. */
export function isGasFeeRouteMounted(status: number, body: unknown): boolean {
  if (status === 404) {
    return false
  }
  if (status === 400 && hasErrorCode(body, 'RequestValidationError')) {
    return true
  }
  if (status === 200 || status === 503) {
    return (
      body != null &&
      typeof body === 'object' &&
      ('gasEstimates' in body || hasErrorCode(body, 'GasEstimationUnavailable'))
    )
  }
  return false
}

export function isGraphQLRouteMounted(status: number, body: unknown): boolean {
  if (status === 404) {
    return false
  }
  if (status === 200 && body != null && typeof body === 'object' && 'data' in body) {
    return true
  }
  // Apollo validation errors still prove the route exists
  if (status === 400 && body != null && typeof body === 'object' && 'errors' in body) {
    return true
  }
  return false
}

const DEFAULT_GAS_STRATEGY = {
  limitInflationFactor: 1.15,
  displayLimitInflationFactor: 1,
  priceInflationFactor: 1.5,
  percentileThresholdFor1559Fee: 75,
}

export async function probeBackendHealth(base: string): Promise<HttpProbeResult> {
  const result = await fetchJson(`${base}/health`)
  const passed = result.ok && result.status === 200
  return {
    ...result,
    label: 'GET /health',
    passed,
    detail: passed ? undefined : 'Backend /health must return 200 before parity probes',
  }
}

export async function probeGasFeeRoute(base: string): Promise<HttpProbeResult> {
  const validation = await fetchJson(`${base}/api/v1/gas-fee`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({}),
  })

  if (!isGasFeeRouteMounted(validation.status, validation.body)) {
    return {
      ...validation,
      label: 'POST /api/v1/gas-fee (route mount)',
      passed: false,
      detail:
        validation.status === 404
          ? 'Gas fee router not mounted — register gasFee router on /api before Cloudflare Gateway proxy'
          : `Expected 400 RequestValidationError for empty body, got ${validation.status}`,
    }
  }

  const live = await fetchJson(`${base}/api/v1/gas-fee`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chainId: 1,
      to: '0x0000000000000000000000000000000000000001',
      from: '0xAAAA44272dc658575Ba38f43C438447dDED45358',
      value: '0',
      data: '0x',
      gasStrategies: [DEFAULT_GAS_STRATEGY],
    }),
  })

  const passed = live.status === 200 || live.status === 503
  return {
    ...live,
    label: 'POST /api/v1/gas-fee (estimate)',
    passed,
    detail: passed
      ? undefined
      : `Expected 200 with gasEstimates or 503 GasEstimationUnavailable, got ${live.status}`,
  }
}

export async function probeTradingQuoteRoute(base: string): Promise<HttpProbeResult> {
  const validation = await fetchJson(`${base}/api/trading/v1/quote`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tokenInChainId: 1, tokenOutChainId: 1 }),
  })

  const passed = isTradingApiQuoteRouteMounted(validation.status, validation.body)
  return {
    ...validation,
    label: 'POST /api/trading/v1/quote (route mount)',
    passed,
    detail: passed
      ? undefined
      : validation.status === 404
      ? 'Trading API quote router not mounted at /api/trading'
      : `Expected 400 RequestValidationError for partial body, got ${validation.status}`,
  }
}

export async function probeGraphQLRoute(
  base: string,
  graphqlPath?: string,
): Promise<HttpProbeResult> {
  const path = graphqlPath ?? getBackendGraphQLHttpPath()
  const result = await fetchJson(`${base}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query: 'query ParityProbe { __typename }' }),
  })

  const passed = isGraphQLRouteMounted(result.status, result.body)
  return {
    ...result,
    label: `POST ${path} (__typename)`,
    passed,
    detail: passed
      ? undefined
      : result.status === 404
      ? 'GraphQL middleware not mounted — check getBackendGraphQLHttpPath() vs setupProxy'
      : `GraphQL probe failed with status ${result.status}`,
  }
}

export async function probeLocalAnvilFundRoute(base: string): Promise<HttpProbeResult> {
  const result = await fetchJson(`${base}/api/local/anvil/fund/enabled`)
  const enabled =
    result.body != null &&
    typeof result.body === 'object' &&
    typeof (result.body as { enabled?: unknown }).enabled === 'boolean'
  const passed = result.status === 200 && enabled
  return {
    ...result,
    label: 'GET /api/local/anvil/fund/enabled',
    passed,
    detail: passed
      ? (result.body as { enabled: boolean }).enabled
        ? 'Local Anvil fund-on-connect enabled'
        : 'Local Anvil fund route mounted (disabled — set REACT_APP_LOCAL_ANVIL_FORK=true for auto-fund)'
      : `Expected 200 { enabled: boolean }, got ${result.status}`,
  }
}

export async function runProductionParityHttpProbes(base: string): Promise<ParityHttpProbeSummary> {
  const probes = await Promise.all([
    probeBackendHealth(base),
    probeGasFeeRoute(base),
    probeTradingQuoteRoute(base),
    probeGraphQLRoute(base),
    probeLocalAnvilFundRoute(base),
  ])

  const failures = probes
    .filter((p) => !p.passed)
    .map((p) => `${p.label}: ${p.detail ?? `status ${p.status}`}`)

  return {
    ok: failures.length === 0,
    probes,
    failures,
  }
}
