import fs from 'node:fs'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { normalizeChainIdForRest } from '../constants/enabledChains.js'

const GENERATED_FIXTURE_RELATIVE_PATH = path.join(
  'packages',
  'uniswap',
  'src',
  'data',
  'rest',
  'fixtures',
  'generated'
)
const BACKEND_PUBLIC_FIXTURE_RELATIVE_PATH = path.join(
  'backend',
  'public',
  'web',
  'connect-rest-fixtures'
)
const APPS_WEB_PUBLIC_FIXTURE_RELATIVE_PATH = path.join(
  'apps',
  'web',
  'public',
  'connect-rest-fixtures'
)

let fixtureDirCache: string | null = null
let fixtureIndexCache: Set<string> | null = null
let fixtureIndexCacheDir: string | null = null
/** Parsed fixture JSON by basename — ExploreStats.chain1.json is ~24MB; re-parse dominated diary latency. */
const parsedFixtureByBasename = new Map<string, unknown>()
/** Ready-to-send JSON strings (ExploreStats with official topTokens stripped). */
const wireJsonByCacheKey = new Map<string, string>()
/** Pre-gzipped wire bodies — ExploreStats ~24MB JSON compresses ~10× for localhost first hit. */
const wireGzipByCacheKey = new Map<string, Buffer>()

/** Test-only: clear module caches when CONNECT_RPC_FIXTURE_DIR changes between cases. */
export function resetConnectRpcFixtureCachesForTests(): void {
  fixtureDirCache = null
  fixtureIndexCache = null
  fixtureIndexCacheDir = null
  parsedFixtureByBasename.clear()
  wireJsonByCacheKey.clear()
  wireGzipByCacheKey.clear()
}

function fixtureDirIndexCount(fixtureDir: string): number {
  const indexPath = path.join(fixtureDir, '_fixture-index.json')
  if (!fs.existsSync(indexPath)) {
    return 0
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { files?: string[] }
    return Array.isArray(parsed.files) ? parsed.files.length : 0
  } catch {
    return 0
  }
}

function resolveFixtureDirCandidates(): string[] {
  return [
    // 1) Backend static fixture mirror: backend/public/web/connect-rest-fixtures
    path.resolve(process.cwd(), BACKEND_PUBLIC_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', BACKEND_PUBLIC_FIXTURE_RELATIVE_PATH),
    // 2) Frontend static fixture mirror: apps/web/public/connect-rest-fixtures
    path.resolve(process.cwd(), APPS_WEB_PUBLIC_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', APPS_WEB_PUBLIC_FIXTURE_RELATIVE_PATH),
    // 3) Generated source snapshots under packages
    path.resolve(process.cwd(), GENERATED_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', GENERATED_FIXTURE_RELATIVE_PATH),
  ]
}

function resolveFixtureDir(): string | null {
  const explicitDir = (process.env.CONNECT_RPC_FIXTURE_DIR || '').trim()
  if (explicitDir) {
    const explicitCandidate = path.isAbsolute(explicitDir)
      ? explicitDir
      : path.resolve(process.cwd(), explicitDir)
    if (fs.existsSync(explicitCandidate)) {
      fixtureDirCache = explicitCandidate
      return explicitCandidate
    }
  }
  if (fixtureDirCache) {
    return fixtureDirCache
  }
  let bestCandidate: string | null = null
  let bestIndexCount = -1
  for (const candidate of resolveFixtureDirCandidates()) {
    if (!fs.existsSync(candidate)) {
      continue
    }
    const indexCount = fixtureDirIndexCount(candidate)
    if (indexCount > bestIndexCount) {
      bestIndexCount = indexCount
      bestCandidate = candidate
    }
  }
  fixtureDirCache = bestCandidate
  return bestCandidate
}

function loadFixtureIndex(): Set<string> {
  const fixtureDir = resolveFixtureDir()
  if (fixtureIndexCache && fixtureIndexCacheDir === fixtureDir) {
    return fixtureIndexCache
  }
  if (!fixtureDir) {
    fixtureIndexCache = new Set()
    fixtureIndexCacheDir = null
    return fixtureIndexCache
  }
  const indexPath = path.join(fixtureDir, '_fixture-index.json')
  if (!fs.existsSync(indexPath)) {
    fixtureIndexCache = new Set()
    fixtureIndexCacheDir = fixtureDir
    return fixtureIndexCache
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { files?: string[] }
    fixtureIndexCache = new Set(Array.isArray(parsed.files) ? parsed.files : [])
  } catch {
    fixtureIndexCache = new Set()
  }
  fixtureIndexCacheDir = fixtureDir
  return fixtureIndexCache
}

function readFixtureJsonByBasename<T>(basename: string): T | null {
  const cached = parsedFixtureByBasename.get(basename)
  if (cached !== undefined) {
    return cached as T
  }
  const fixtureDir = resolveFixtureDir()
  if (!fixtureDir) {
    return null
  }
  const index = loadFixtureIndex()
  if (index.size > 0 && !index.has(basename)) {
    return null
  }
  const filePath = path.join(fixtureDir, basename)
  if (!fs.existsSync(filePath)) {
    return null
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
    parsedFixtureByBasename.set(basename, parsed)
    return parsed
  } catch {
    return null
  }
}

function unwrapFixtureData(fixture: unknown): unknown {
  if (fixture && typeof fixture === 'object' && 'data' in (fixture as Record<string, unknown>)) {
    const data = (fixture as Record<string, unknown>).data
    if (data !== undefined) {
      return data
    }
  }
  return fixture
}

/**
 * Wire JSON for ConnectRPC HTTP responses. Cached after first build so ExploreStats
 * (~24MB) is not re-parsed / re-stringified on every Playwright leaderboard load.
 */
export function readChainScopedFixtureWireJson(
  method: 'ExploreStats' | 'ProtocolStats' | 'TokenRankings',
  chainId: unknown,
): string | null {
  if (!canUseFixtureMethod(method)) {
    return null
  }
  const basename = `${method}.${chainIdToFixtureKey(chainId)}.json`
  const cacheKey = basename
  const cached = wireJsonByCacheKey.get(cacheKey)
  if (cached !== undefined) {
    return cached
  }
  const fixture = readFixtureJsonByBasename<unknown>(basename)
  if (fixture == null) {
    return null
  }
  const data = unwrapFixtureData(fixture)
  let payload: unknown = data
  if (method === 'ExploreStats' && data && typeof data === 'object' && !Array.isArray(data)) {
    const root = data as Record<string, unknown>
    const stats = root.stats
    if (stats && typeof stats === 'object' && !Array.isArray(stats)) {
      // Official ExploreStats route does not expose topTokens — strip once for the wire cache.
      const { topTokens: _topTokens, ...statsRest } = stats as Record<string, unknown>
      payload = { ...root, stats: statsRest }
    }
  }
  try {
    const wire = JSON.stringify(payload)
    wireJsonByCacheKey.set(cacheKey, wire)
    return wire
  } catch {
    return null
  }
}

/**
 * Pre-gzipped wire for ConnectRPC HTTP when the client sends Accept-Encoding: gzip.
 * Built once at warmup / first read so ExploreStats first-hit is not CPU+transfer bound on ~24MB.
 */
export function readChainScopedFixtureWireGzip(
  method: 'ExploreStats' | 'ProtocolStats' | 'TokenRankings',
  chainId: unknown,
): Buffer | null {
  if (!canUseFixtureMethod(method)) {
    return null
  }
  const cacheKey = `${method}.${chainIdToFixtureKey(chainId)}.json`
  const cached = wireGzipByCacheKey.get(cacheKey)
  if (cached) {
    return cached
  }
  const wire = readChainScopedFixtureWireJson(method, chainId)
  if (!wire) {
    return null
  }
  try {
    const gzipped = gzipSync(Buffer.from(wire, 'utf8'), { level: 6 })
    wireGzipByCacheKey.set(cacheKey, gzipped)
    return gzipped
  } catch {
    return null
  }
}

function chainIdToFixtureKey(chainId: unknown): string {
  const normalized = normalizeChainIdForRest(chainId as string | number | null | undefined)
  if (normalized === 'ALL_NETWORKS') {
    return 'ALL_NETWORKS'
  }
  const parsed = parseInt(normalized, 10)
  if (Number.isFinite(parsed) && parsed > 0) {
    return `chain${parsed}`
  }
  return 'ALL_NETWORKS'
}

export function canUseGeneratedConnectRpcFixtures(): boolean {
  return (
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES === '1' ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES === 'true'
  )
}

export function canUseGeneratedExploreConnectRpcFixtures(): boolean {
  return (
    canUseGeneratedConnectRpcFixtures() ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE === '1' ||
    process.env.CONNECT_RPC_USE_GENERATED_FIXTURES_EXPLORE === 'true'
  )
}

function canUseFixtureMethod(method: 'ExploreStats' | 'ProtocolStats' | 'TokenRankings'): boolean {
  if (method === 'ExploreStats') {
    return canUseGeneratedExploreConnectRpcFixtures()
  }
  return canUseGeneratedConnectRpcFixtures()
}

export function getConnectRpcFixtureRuntimeInfo(): {
  enabled: boolean
  fixtureDir: string | null
  fixtureIndexCount: number
} {
  const fixtureDir = resolveFixtureDir()
  const index = loadFixtureIndex()
  return {
    enabled: canUseGeneratedConnectRpcFixtures(),
    fixtureDir,
    fixtureIndexCount: index.size,
  }
}

export function readChainScopedFixture<T>(
  method: 'ExploreStats' | 'ProtocolStats' | 'TokenRankings',
  chainId: unknown
): T | null {
  if (!canUseFixtureMethod(method)) {
    return null
  }
  const basename = `${method}.${chainIdToFixtureKey(chainId)}.json`
  return readFixtureJsonByBasename<T>(basename)
}

function fnv1a32(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}

const EVM_ADDRESS_REGEX = /^0x[a-fA-F0-9]{40}$/

function normalizeAddressesDeep(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    if (EVM_ADDRESS_REGEX.test(value)) {
      return value.toLowerCase()
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.map(normalizeAddressesDeep)
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>
    const keys = Object.keys(obj).sort()
    const out: Record<string, unknown> = {}
    for (const key of keys) {
      out[key] = normalizeAddressesDeep(obj[key])
    }
    return out
  }
  return value
}

function poolsFixtureId(wireJson: Record<string, unknown>): string {
  const serialized = JSON.stringify(normalizeAddressesDeep(wireJson))
  const a = fnv1a32(serialized)
  const b = fnv1a32(`${serialized}|poolsFixture`)
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

export function readPoolsUnaryFixture<T>(
  rpcMethod: 'GetPair' | 'GetPool' | 'ListPools' | 'GetRewards' | 'GetPosition' | 'ListPositions' | 'SearchTokens',
  wireJson: Record<string, unknown>
): T | null {
  if (!canUseGeneratedConnectRpcFixtures()) {
    return null
  }
  const basename = `${rpcMethod}.${poolsFixtureId(wireJson)}.json`
  return readFixtureJsonByBasename<T>(basename)
}

