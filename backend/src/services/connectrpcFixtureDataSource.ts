import fs from 'node:fs'
import path from 'node:path'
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

function resolveFixtureDir(): string | null {
  if (fixtureDirCache) {
    return fixtureDirCache
  }
  const explicitDir = (process.env.CONNECT_RPC_FIXTURE_DIR || '').trim()
  if (explicitDir) {
    const explicitCandidate = path.resolve(process.cwd(), explicitDir)
    if (fs.existsSync(explicitCandidate)) {
      fixtureDirCache = explicitCandidate
      return explicitCandidate
    }
  }
  const candidates = [
    // 1) Backend static fixture mirror (requested path): backend/public/web/connect-rest-fixtures
    path.resolve(process.cwd(), BACKEND_PUBLIC_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', BACKEND_PUBLIC_FIXTURE_RELATIVE_PATH),
    // 2) Frontend static fixture mirror: apps/web/public/connect-rest-fixtures
    path.resolve(process.cwd(), APPS_WEB_PUBLIC_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', APPS_WEB_PUBLIC_FIXTURE_RELATIVE_PATH),
    // 3) Generated source snapshots under packages
    path.resolve(process.cwd(), GENERATED_FIXTURE_RELATIVE_PATH),
    path.resolve(process.cwd(), '..', GENERATED_FIXTURE_RELATIVE_PATH),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      fixtureDirCache = candidate
      return candidate
    }
  }
  return null
}

function loadFixtureIndex(): Set<string> {
  if (fixtureIndexCache) {
    return fixtureIndexCache
  }
  const fixtureDir = resolveFixtureDir()
  if (!fixtureDir) {
    fixtureIndexCache = new Set()
    return fixtureIndexCache
  }
  const indexPath = path.join(fixtureDir, '_fixture-index.json')
  if (!fs.existsSync(indexPath)) {
    fixtureIndexCache = new Set()
    return fixtureIndexCache
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(indexPath, 'utf8')) as { files?: string[] }
    fixtureIndexCache = new Set(Array.isArray(parsed.files) ? parsed.files : [])
  } catch {
    fixtureIndexCache = new Set()
  }
  return fixtureIndexCache
}

function readFixtureJsonByBasename<T>(basename: string): T | null {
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
    return JSON.parse(fs.readFileSync(filePath, 'utf8')) as T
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
  if (!canUseGeneratedConnectRpcFixtures()) {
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

