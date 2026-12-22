export type CloudFunctionsHttpProbeResult = {
  label: string
  passed: boolean
  status: number
  detail?: string
}

export type CloudFunctionsParitySummary = {
  ok: boolean
  probes: CloudFunctionsHttpProbeResult[]
  failures: string[]
}

const USDC = {
  network: 'ethereum',
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  symbol: 'USDC',
}

export function isTokenMetaHtml(body: string, symbol: string): boolean {
  return (
    body.includes(`<meta property="og:title" content="Get ${symbol} on Uniswap"`) &&
    body.includes('property="twitter:card"')
  )
}

export function isDefaultSpaMetaHtml(body: string): boolean {
  return (
    body.includes('<title>Uniswap Interface</title>') &&
    body.includes('<meta property="og:title" content="Uniswap Interface"')
  )
}

async function fetchText(url: string, init?: RequestInit): Promise<{ status: number; body: string }> {
  const res = await fetch(url, { ...init, redirect: 'manual' })
  return { status: res.status, body: await res.text() }
}

export async function probeDefaultSpaMeta(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = '/swap'
  const { status, body } = await fetchText(`${origin}${path}`)
  const passed = status === 200 && isDefaultSpaMetaHtml(body)
  return {
    label: `GET ${path} default SPA meta`,
    passed,
    status,
    detail: passed ? undefined : 'missing default og:title / shell',
  }
}

export async function probeTokenExploreMeta(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = `/explore/tokens/${USDC.network}/${USDC.address}`
  const { status, body } = await fetchText(`${origin}${path}`)
  const passed = status === 200 && isTokenMetaHtml(body, USDC.symbol)
  return {
    label: `GET ${path} token meta`,
    passed,
    status,
    detail: passed ? undefined : 'missing token og:title',
  }
}

export async function probeLegacyTokensMeta(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = `/tokens/${USDC.network}/${USDC.address}`
  const { status, body } = await fetchText(`${origin}${path}`)
  const passed = status === 200 && isTokenMetaHtml(body, USDC.symbol)
  return {
    label: `GET ${path} legacy /tokens meta`,
    passed,
    status,
    detail: passed ? undefined : 'legacy /tokens missing token meta',
  }
}

export async function probeTokenOgImage(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = `/api/image/tokens/${USDC.network}/${USDC.address}`
  const res = await fetch(`${origin}${path}`, { redirect: 'manual' })
  const contentType = res.headers.get('content-type') ?? ''
  const passed = res.status === 200 && /image\/png/i.test(contentType)
  return {
    label: `GET ${path} token OG PNG`,
    passed,
    status: res.status,
    detail: passed ? undefined : `expected image/png, got ${contentType || res.status}`,
  }
}

export async function probeConfigDiagnostics(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = '/api/config/diagnostics'
  const res = await fetch(`${origin}${path}`, { redirect: 'manual' })
  let passed = res.ok
  let detail: string | undefined
  if (passed) {
    try {
      const json = (await res.json()) as { version?: string; diagnostics?: unknown }
      passed = json.version === '1.0' && json.diagnostics != null
      detail = passed ? undefined : 'diagnostics JSON shape invalid'
    } catch {
      passed = false
      detail = 'diagnostics response is not JSON'
    }
  } else {
    detail = `status ${res.status}`
  }
  return { label: `GET ${path} config diagnostics`, passed, status: res.status, detail }
}

export async function probeMiddlewareGraphqlProxy(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = '/v1/graphql'
  const res = await fetch(`${origin}${path}`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: '{ __typename }' }),
    redirect: 'manual',
  })
  let passed = res.ok
  let detail: string | undefined
  if (passed) {
    try {
      const json = (await res.json()) as { data?: { __typename?: string } }
      passed = json.data?.__typename === 'Query'
      detail = passed ? undefined : 'GraphQL __typename missing'
    } catch {
      passed = false
      detail = 'GraphQL proxy response is not JSON'
    }
  } else {
    detail = `status ${res.status}`
  }
  return { label: `POST ${path} middleware GraphQL proxy`, passed, status: res.status, detail }
}

export async function probeMiddlewareApiProxy(origin: string): Promise<CloudFunctionsHttpProbeResult> {
  const path = '/api/permit2/health'
  const res = await fetch(`${origin}${path}`, { redirect: 'manual' })
  const passed = res.status === 200
  return {
    label: `GET ${path} middleware API proxy`,
    passed,
    status: res.status,
    detail: passed ? undefined : `expected 200, got ${res.status}`,
  }
}

/** Subset smoke used by local-production-parity + `yarn verify:cloud-functions-parity`. */
export async function runCloudFunctionsParityHttpProbes(origin: string): Promise<CloudFunctionsParitySummary> {
  const normalized = origin.replace(/\/$/, '')
  const probes = await Promise.all([
    probeDefaultSpaMeta(normalized),
    probeTokenExploreMeta(normalized),
    probeLegacyTokensMeta(normalized),
    probeTokenOgImage(normalized),
    probeConfigDiagnostics(normalized),
    probeMiddlewareGraphqlProxy(normalized),
    probeMiddlewareApiProxy(normalized),
  ])
  const failures = probes.filter((p) => !p.passed).map((p) => `${p.label}: ${p.detail ?? `status ${p.status}`}`)
  return { ok: failures.length === 0, probes, failures }
}
