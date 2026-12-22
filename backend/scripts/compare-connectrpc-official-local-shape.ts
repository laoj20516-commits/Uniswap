import fs from 'node:fs'
import path from 'node:path'

type ManifestEntry = {
  id: string
  path: string
  message: Record<string, unknown>
  group?: string
}

type CompareResult = {
  id: string
  endpointPath: string
  officialStatus: number
  localStatus: number
  missingInLocal: string[]
  extraInLocal: string[]
}

const LOCAL_BASE = (process.env.CONNECT_RPC_LOCAL_BASE ?? 'http://127.0.0.1:4000').replace(
  /\/$/,
  '',
)
const OFFICIAL_BASE_DEFAULT = (
  process.env.CONNECT_RPC_OFFICIAL_BASE ?? 'https://interface.gateway.uniswap.org'
).replace(/\/$/, '')
const OFFICIAL_BASE_MODE = (process.env.COMPARE_OFFICIAL_BASE_MODE || 'official')
  .trim()
  .toLowerCase()
const OFFICIAL_BASE_MIRROR = (process.env.COMPARE_OFFICIAL_BASE_MIRROR || LOCAL_BASE).replace(
  /\/$/,
  '',
)
const OFFICIAL_BASE =
  OFFICIAL_BASE_MODE === 'local-mirror' ? OFFICIAL_BASE_MIRROR : OFFICIAL_BASE_DEFAULT
const INCLUDE_POOLS = process.env.COMPARE_INCLUDE_POOLS === '1'
const INCLUDE_ALL = process.env.COMPARE_INCLUDE_ALL === '1'
const GATE_MODE = (process.env.COMPARE_GATE_MODE || 'strict').toLowerCase() // strict | report
const FORCE_STRICT_LOCAL = process.env.COMPARE_LOCAL_FORCE_STRICT_OFFICIAL_SHAPE === '1'
const OFFICIAL_AUTH_BEARER = (
  process.env.COMPARE_OFFICIAL_AUTH_BEARER ||
  process.env.CONNECT_RPC_OFFICIAL_AUTH_BEARER ||
  ''
).trim()
const OFFICIAL_AUTH_HEADER_NAME = (
  process.env.COMPARE_OFFICIAL_AUTH_HEADER_NAME ||
  process.env.CONNECT_RPC_OFFICIAL_AUTH_HEADER_NAME ||
  ''
).trim()
const OFFICIAL_AUTH_HEADER_VALUE = (
  process.env.COMPARE_OFFICIAL_AUTH_HEADER_VALUE ||
  process.env.CONNECT_RPC_OFFICIAL_AUTH_HEADER_VALUE ||
  ''
).trim()

function parseCsvSet(value: string | undefined): Set<string> {
  if (!value) {
    return new Set()
  }
  return new Set(
    value
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  )
}

const ENDPOINT_ALLOWLIST = parseCsvSet(process.env.COMPARE_ENDPOINT_ALLOWLIST_IDS)
const ENDPOINT_DENYLIST = parseCsvSet(process.env.COMPARE_ENDPOINT_DENYLIST_IDS)
const GATE_ALLOWLIST = parseCsvSet(process.env.COMPARE_GATE_ALLOWLIST_IDS)
const GATE_DENYLIST = parseCsvSet(process.env.COMPARE_GATE_DENYLIST_IDS)

function readManifest(): ManifestEntry[] {
  const manifestPath = path.join(
    process.cwd(),
    '..',
    'packages',
    'uniswap',
    'src',
    'data',
    'rest',
    'fixtures',
    'connectRestFixtures.manifest.json',
  )
  const raw = fs.readFileSync(manifestPath, 'utf8')
  const parsed = JSON.parse(raw) as { entries: ManifestEntry[] }
  return parsed.entries
}

function shouldInclude(entry: ManifestEntry): boolean {
  if (!INCLUDE_POOLS && entry.group === 'pools') {
    return false
  }
  if (INCLUDE_ALL) {
    return true
  }
  // Align default with manifest enabled=true behavior used in fixture generation.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const enabledByManifest = (entry as any).enabled === true
  if (!enabledByManifest) {
    return false
  }
  if (ENDPOINT_ALLOWLIST.size > 0 && !ENDPOINT_ALLOWLIST.has(entry.id)) {
    return false
  }
  if (ENDPOINT_DENYLIST.has(entry.id)) {
    return false
  }
  return true
}

function isGateScoped(entryId: string): boolean {
  if (GATE_ALLOWLIST.size > 0 && !GATE_ALLOWLIST.has(entryId)) {
    return false
  }
  if (GATE_DENYLIST.has(entryId)) {
    return false
  }
  return true
}

function buildUrl(base: string, endpointPath: string, message: Record<string, unknown>): string {
  const query = new URLSearchParams({
    connect: 'v1',
    encoding: 'json',
    message: JSON.stringify(message),
  })
  return `${base}${endpointPath}?${query.toString()}`
}

function valueType(value: unknown): string {
  if (value === null) {
    return 'null'
  }
  if (Array.isArray(value)) {
    return 'array'
  }
  return typeof value
}

function collectShapePaths(
  value: unknown,
  prefix = '$',
  out: Set<string> = new Set(),
  depth = 0,
  maxDepth = 6,
): Set<string> {
  if (depth > maxDepth) {
    out.add(`${prefix}:depth_limit`)
    return out
  }

  const vt = valueType(value)
  out.add(`${prefix}:${vt}`)

  if (value === null || value === undefined) {
    return out
  }

  if (Array.isArray(value)) {
    const sample = value.slice(0, 3)
    for (const item of sample) {
      collectShapePaths(item, `${prefix}[]`, out, depth + 1, maxDepth)
    }
    return out
  }

  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj).sort()
    out.add(`${prefix}.__keys__:${keys.join(',')}`)
    for (const key of keys) {
      collectShapePaths(obj[key], `${prefix}.${key}`, out, depth + 1, maxDepth)
    }
  }

  return out
}

async function fetchJson(
  url: string,
  options: { forceStrictLocal?: boolean; officialRequest?: boolean } = {},
): Promise<{ status: number; body: unknown }> {
  const headers: Record<string, string> = { accept: '*/*', origin: 'https://app.uniswap.org' }
  if (options.forceStrictLocal) {
    headers['x-connect-rpc-strict-official-shape'] = '1'
  }
  if (options.officialRequest) {
    if (OFFICIAL_AUTH_BEARER !== '') {
      headers.Authorization = `Bearer ${OFFICIAL_AUTH_BEARER}`
    }
    if (OFFICIAL_AUTH_HEADER_NAME !== '' && OFFICIAL_AUTH_HEADER_VALUE !== '') {
      headers[OFFICIAL_AUTH_HEADER_NAME] = OFFICIAL_AUTH_HEADER_VALUE
    }
  }
  const res = await fetch(url, { method: 'GET', headers })
  const text = await res.text()
  let body: unknown = text
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    // keep raw text
  }
  return { status: res.status, body }
}

async function compareEntry(entry: ManifestEntry): Promise<CompareResult> {
  const officialUrl = buildUrl(OFFICIAL_BASE, entry.path, entry.message)
  const localUrl = buildUrl(LOCAL_BASE, entry.path, entry.message)
  const mirrorModeUseStrict = OFFICIAL_BASE_MODE === 'local-mirror' && FORCE_STRICT_LOCAL

  const [official, local] = await Promise.all([
    fetchJson(officialUrl, { officialRequest: true, forceStrictLocal: mirrorModeUseStrict }),
    fetchJson(localUrl, { forceStrictLocal: FORCE_STRICT_LOCAL }),
  ])

  const officialShape = collectShapePaths(official.body)
  const localShape = collectShapePaths(local.body)

  const missingInLocal = [...officialShape].filter((p) => !localShape.has(p)).sort()
  const extraInLocal = [...localShape].filter((p) => !officialShape.has(p)).sort()

  return {
    id: entry.id,
    endpointPath: entry.path,
    officialStatus: official.status,
    localStatus: local.status,
    missingInLocal,
    extraInLocal,
  }
}

async function main(): Promise<void> {
  const entries = readManifest().filter(shouldInclude)
  console.log(`[compare] official=${OFFICIAL_BASE}`)
  console.log(`[compare] local=${LOCAL_BASE}`)
  console.log(`[compare] officialBaseMode=${OFFICIAL_BASE_MODE}`)
  if (OFFICIAL_BASE_MODE === 'local-mirror') {
    console.log(`[compare] officialBaseMirror=${OFFICIAL_BASE_MIRROR}`)
  }
  console.log(`[compare] includePools=${INCLUDE_POOLS} includeAll=${INCLUDE_ALL}`)
  console.log(`[compare] gateMode=${GATE_MODE}`)
  console.log(`[compare] forceStrictLocal=${FORCE_STRICT_LOCAL}`)
  console.log(
    `[compare] officialAuth=${
      OFFICIAL_AUTH_BEARER !== '' ||
      (OFFICIAL_AUTH_HEADER_NAME !== '' && OFFICIAL_AUTH_HEADER_VALUE !== '')
        ? 'enabled'
        : 'disabled'
    }`,
  )
  if (ENDPOINT_ALLOWLIST.size > 0) {
    console.log(`[compare] endpointAllowlist=${[...ENDPOINT_ALLOWLIST].join(',')}`)
  }
  if (ENDPOINT_DENYLIST.size > 0) {
    console.log(`[compare] endpointDenylist=${[...ENDPOINT_DENYLIST].join(',')}`)
  }
  if (GATE_ALLOWLIST.size > 0) {
    console.log(`[compare] gateAllowlist=${[...GATE_ALLOWLIST].join(',')}`)
  }
  if (GATE_DENYLIST.size > 0) {
    console.log(`[compare] gateDenylist=${[...GATE_DENYLIST].join(',')}`)
  }
  console.log(`[compare] entries=${entries.length}`)

  const results: CompareResult[] = []
  for (const entry of entries) {
    // eslint-disable-next-line no-await-in-loop
    const result = await compareEntry(entry)
    results.push(result)
    const statusLine = `${entry.id} :: official=${result.officialStatus} local=${result.localStatus}`
    if (result.missingInLocal.length === 0 && result.extraInLocal.length === 0) {
      console.log(`[OK] ${statusLine}`)
    } else {
      console.log(
        `[DIFF] ${statusLine} missingInLocal=${result.missingInLocal.length} extraInLocal=${result.extraInLocal.length}`,
      )
    }
  }

  const failures = results.filter(
    (r) =>
      r.officialStatus !== r.localStatus ||
      r.missingInLocal.length > 0 ||
      r.extraInLocal.length > 0,
  )
  const gateFailures = failures.filter((r) => isGateScoped(r.id))

  const reportPath = path.join(process.cwd(), 'connectrpc-shape-compare-report.json')
  fs.writeFileSync(
    reportPath,
    `${JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        config: {
          officialBase: OFFICIAL_BASE,
          officialBaseMode: OFFICIAL_BASE_MODE,
          officialBaseMirror:
            OFFICIAL_BASE_MODE === 'local-mirror' ? OFFICIAL_BASE_MIRROR : undefined,
          localBase: LOCAL_BASE,
          includePools: INCLUDE_POOLS,
          includeAll: INCLUDE_ALL,
          gateMode: GATE_MODE,
          forceStrictLocal: FORCE_STRICT_LOCAL,
          officialAuthBearerSet: OFFICIAL_AUTH_BEARER !== '',
          officialAuthHeaderName: OFFICIAL_AUTH_HEADER_NAME || undefined,
          endpointAllowlistIds: [...ENDPOINT_ALLOWLIST],
          endpointDenylistIds: [...ENDPOINT_DENYLIST],
          gateAllowlistIds: [...GATE_ALLOWLIST],
          gateDenylistIds: [...GATE_DENYLIST],
        },
        totals: {
          compared: results.length,
          failures: failures.length,
          gateFailures: gateFailures.length,
        },
        results,
      },
      null,
      2,
    )}\n`,
    'utf8',
  )
  console.log(`[compare] report=${reportPath}`)
  console.log(`[compare] failures=${failures.length}/${results.length}`)
  console.log(`[compare] gateFailures=${gateFailures.length}/${results.length}`)

  if (GATE_MODE === 'strict' && gateFailures.length > 0) {
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error('[compare] fatal:', error)
  process.exit(1)
})
