/**
 * Shared TokenProjects fixture wire + stable id (aligned with connectRestPoolsFixtureHash FNV-1a).
 * Used by generate-tokenProjects-fixtures.mjs and compare-tokenProjects-official-vs-local.mjs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const FIXTURES_DIR = join(dirname(fileURLToPath(import.meta.url)), 'generated')

/** Mirrors packages/uniswap/.../queries.graphql TokenProjects + quick-row fields */
export const TOKEN_PROJECTS_QUERY = `
query TokenProjects($contracts: [ContractInput!]!) {
  tokenProjects(contracts: $contracts) {
    id
    logo { id url }
    safetyLevel
    tokens {
      id
      address
      chain
      decimals
      name
      standard
      symbol
      feeData { buyFeeBps sellFeeBps }
      protectionInfo {
        result
        attackTypes
        blockaidFees { buy sell transfer }
      }
    }
  }
}
`

/** Wire contracts for gateway + local GraphQL (chain enum strings). */
export const CONTRACTS = [
  { chain: 'ETHEREUM', address: null },
  { chain: 'POLYGON', address: null },
  { chain: 'BNB', address: null },
  { chain: 'CELO', address: null },
  { chain: 'AVALANCHE', address: null },
  { chain: 'ETHEREUM', address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' },
  { chain: 'ETHEREUM', address: '0xdac17f958d2ee523a2206206994597c13d831ec7' },
  { chain: 'ETHEREUM', address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599' },
  { chain: 'ETHEREUM', address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
]

const UINT32_MOD = 0x1_0000_0000

function toUint32(n) {
  const m = n % UINT32_MOD
  return m < 0 ? m + UINT32_MOD : m
}

function uint32Xor(a, b) {
  const ua = toUint32(a)
  const ub = toUint32(b)
  let out = 0
  for (let i = 0; i < 32; i++) {
    const mask = 2 ** i
    const abit = Math.floor(ua / mask) % 2
    const bbit = Math.floor(ub / mask) % 2
    if (abit !== bbit) {
      out += mask
    }
  }
  return out
}

function imulUint32ToUnsigned(a, b) {
  return toUint32(Math.imul(a, b))
}

function fnv1a32(input) {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h = uint32Xor(h, input.charCodeAt(i))
    h = imulUint32ToUnsigned(h, 0x01000193)
  }
  return h
}

function normalizeAddressesDeep(value) {
  if (value === null || value === undefined) {
    return value
  }
  if (typeof value === 'string') {
    if (/^0x[a-fA-F0-9]{40}$/.test(value)) {
      return value.toLowerCase()
    }
    return value
  }
  if (Array.isArray(value)) {
    return value.map(normalizeAddressesDeep)
  }
  if (typeof value === 'object') {
    const o = value
    const keys = Object.keys(o).sort()
    const out = {}
    for (const k of keys) {
      out[k] = normalizeAddressesDeep(o[k])
    }
    return out
  }
  return value
}

export function stableStringifyNormalizedJson(value) {
  return JSON.stringify(normalizeAddressesDeep(value))
}

/** 16 hex chars — dual FNV-1a on variables payload (sync with connectRestPoolsFixtureHash). */
export function tokenProjectsFixtureId(wireVariables) {
  const s = stableStringifyNormalizedJson(wireVariables)
  const a = fnv1a32(s)
  const b = fnv1a32(`${s}|tokenProjectsFixture`)
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0')
}

export function tokenProjectsFixtureBasename(wireVariables = { contracts: CONTRACTS }) {
  return `TokenProjects.${tokenProjectsFixtureId(wireVariables)}.json`
}

export function tokenProjectsFixturePath(wireVariables) {
  return join(FIXTURES_DIR, tokenProjectsFixtureBasename(wireVariables))
}

export function writeTokenProjectsFixture(projects, meta = {}) {
  mkdirSync(FIXTURES_DIR, { recursive: true })
  const variables = { contracts: CONTRACTS }
  const outFile = tokenProjectsFixtureBasename(variables)
  const payload = {
    _meta: {
      generatedAt: new Date().toISOString(),
      fixtureId: tokenProjectsFixtureId(variables),
      operationName: 'TokenProjects',
      source: meta.source ?? 'unknown',
      ...meta,
    },
    data: projects,
  }
  const abs = join(FIXTURES_DIR, outFile)
  writeFileSync(abs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  return abs
}

export function readTokenProjectsFixture(filePath) {
  const raw = readFileSync(filePath, 'utf8')
  const json = JSON.parse(raw)
  if (json && typeof json === 'object' && 'data' in json) {
    return { projects: json.data, meta: json._meta ?? null, path: filePath }
  }
  if (Array.isArray(json)) {
    return { projects: json, meta: null, path: filePath }
  }
  throw new Error(`TokenProjects fixture missing .data: ${filePath}`)
}

export function findLatestTokenProjectsFixture() {
  const primary = tokenProjectsFixturePath()
  if (existsSync(primary)) {
    return primary
  }
  return null
}

/** Short stable alias for docs / manual copy (same content as hashed file). */
export const FIXTURE_ALIAS_BASENAME = 'TokenProjects.mainnet-quick.json'

export function writeTokenProjectsFixtureAlias(projects, meta = {}) {
  mkdirSync(FIXTURES_DIR, { recursive: true })
  const variables = { contracts: CONTRACTS }
  const payload = {
    _meta: {
      generatedAt: new Date().toISOString(),
      fixtureId: tokenProjectsFixtureId(variables),
      operationName: 'TokenProjects',
      alias: FIXTURE_ALIAS_BASENAME,
      ...meta,
    },
    data: projects,
  }
  const abs = join(FIXTURES_DIR, FIXTURE_ALIAS_BASENAME)
  writeFileSync(abs, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  return abs
}

export const OFFICIAL_REFERENCE_BASENAME = 'TokenProjects.mainnet-quick.official-reference.json'

export function resolveOfficialReferenceFixturePath() {
  const envPath = (process.env.TOKEN_PROJECTS_OFFICIAL_REFERENCE_FILE || '').trim()
  if (envPath && existsSync(envPath)) {
    return envPath
  }
  const bundled = join(dirname(fileURLToPath(import.meta.url)), OFFICIAL_REFERENCE_BASENAME)
  if (existsSync(bundled)) {
    return bundled
  }
  return null
}

export function resolveTokenProjectsFixturePath() {
  const envPath = (process.env.TOKEN_PROJECTS_FIXTURE_FILE || '').trim()
  if (envPath && existsSync(envPath)) {
    return envPath
  }
  const alias = join(FIXTURES_DIR, FIXTURE_ALIAS_BASENAME)
  if (existsSync(alias)) {
    return alias
  }
  return findLatestTokenProjectsFixture()
}
