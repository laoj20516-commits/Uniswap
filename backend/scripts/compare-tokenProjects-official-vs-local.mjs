#!/usr/bin/env node
/**
 * Compare tokenProjects: official (live → fixture → .tmp) vs local (HTTP → in-process service → .tmp).
 *
 * Usage (repo root):
 *   yarn workspace backend compare:tokenProjects
 *
 * See backend/scripts/fixtures/README-tokenProjects-fixtures.md
 */
import axios from 'axios'
import { config } from 'dotenv'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CONTRACTS,
  TOKEN_PROJECTS_QUERY,
  readTokenProjectsFixture,
  resolveOfficialReferenceFixturePath,
  resolveTokenProjectsFixturePath,
} from './fixtures/tokenProjectsFixtures.shared.mjs'

function unwrapImageProxyUrl(url) {
  if (!url || typeof url !== 'string') return url
  const trimmed = url.trim()
  if (!trimmed.includes('/api/image-proxy')) return trimmed
  try {
    const u = new URL(trimmed, 'http://127.0.0.1:3000')
    const inner = u.searchParams.get('url')
    if (inner) return decodeURIComponent(inner)
  } catch {
    /* ignore */
  }
  return trimmed
}

function normalizeLogoUrlForCompare(url) {
  const u = unwrapImageProxyUrl(url ?? '')
  return u.replace(/\?.*$/, '').toLowerCase()
}

function coingeckoImageId(url) {
  const m = normalizeLogoUrlForCompare(url).match(/coingecko\.com\/coins\/images\/(\d+)/)
  return m ? m[1] : null
}

function logosMatchOfficial(offUrl, locUrl) {
  const off = normalizeLogoUrlForCompare(offUrl)
  const loc = normalizeLogoUrlForCompare(locUrl)
  if (!off || !loc) return off === loc
  if (off === loc) return true
  const offCg = coingeckoImageId(off)
  const locCg = coingeckoImageId(loc)
  if (offCg && locCg && offCg === locCg) return true
  if (off.includes('uniswap/assets') && loc.includes('uniswap/assets')) {
    return off.replace(/0x[a-f0-9]{40}/g, '') === loc.replace(/0x[a-f0-9]{40}/g, '')
  }
  return false
}

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '../..')
config({ path: join(repoRoot, '.env.defaults'), override: false })

const OFFICIAL_URL =
  (process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim().replace(/\/$/, '') ||
  'https://graphql.interface.gateway.uniswap.org/v1/graphql'
const LOCAL_URL = process.env.LOCAL_GRAPHQL_URL ?? 'http://127.0.0.1:4000/v1/graphql'
const TMP_OFFICIAL = join(__dirname, '.tmp-official-tokenProjects.json')
const TMP_LOCAL = join(__dirname, '.tmp-local-tokenProjects.json')

const MAINNET_QUICK = [
  { key: 'ETH', match: (t) => t?.standard === 'NATIVE' || t?.address == null },
  { key: 'USDC', match: (t) => t?.symbol === 'USDC' && t?.chain === 'ETHEREUM' },
  { key: 'USDT', match: (t) => t?.symbol === 'USDT' && t?.chain === 'ETHEREUM' },
  { key: 'WBTC', match: (t) => t?.symbol === 'WBTC' && t?.chain === 'ETHEREUM' },
  { key: 'WETH', match: (t) => t?.symbol === 'WETH' && t?.chain === 'ETHEREUM' },
]

function shapeOf(value, depth = 0) {
  if (depth > 10) return '…'
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return `[${shapeOf(value[0], depth + 1)}]`
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort()
    return `{${keys.map((k) => `${k}:${shapeOf(value[k], depth + 1)}`).join(',')}}`
  }
  return typeof value
}

function flattenMainnetTokens(projects) {
  const out = []
  for (const p of projects ?? []) {
    for (const t of p?.tokens ?? []) {
      if (t?.chain === 'ETHEREUM') out.push(t)
    }
  }
  return out
}

function pickQuickRow(projects) {
  const tokens = flattenMainnetTokens(projects)
  const row = {}
  for (const { key, match } of MAINNET_QUICK) {
    row[key] = tokens.find(match) ?? null
  }
  return row
}

function summarizeToken(t) {
  if (!t) return null
  const project = t._projectLogoUrl != null ? { logoUrl: t._projectLogoUrl } : undefined
  return {
    id: t.id ?? null,
    chain: t.chain ?? null,
    address: t.address ?? null,
    symbol: t.symbol ?? null,
    name: t.name ?? null,
    standard: t.standard ?? null,
    decimals: t.decimals ?? null,
    feeData: t.feeData ?? null,
    protectionInfo: t.protectionInfo ?? null,
    ...project,
  }
}

function valuesEqual(a, b) {
  if (a == null && b == null) return true
  if (a == null || b == null) return false
  return a === b
}

/** Official gateway returns one project per contract input, in request order. */
function alignProjectsToContracts(projects, contracts) {
  const list = (projects ?? []).filter(Boolean)
  if (list.length === contracts.length) {
    return list.map((project, i) => ({ project, label: contractLabel(contracts[i], i) }))
  }
  return list.map((project, i) => ({ project, label: String(i) }))
}

function contractLabel(contract, index) {
  const addr = contract?.address == null || contract?.address === '' ? 'native' : contract.address
  return `${index}:${contract?.chain ?? '?'}/${addr}`
}

function diffShapes(a, b, path = 'root') {
  const diffs = []
  if (a == null && b == null) return diffs
  if (a == null || b == null) {
    diffs.push(
      `${path}: ${a == null ? 'null/undefined' : 'value'} vs ${
        b == null ? 'null/undefined' : 'value'
      }`,
    )
    return diffs
  }
  if (typeof a !== typeof b) {
    diffs.push(`${path}: type ${typeof a} vs ${typeof b}`)
    return diffs
  }
  if (typeof a !== 'object') {
    if (path.includes('.logo.url') || path.endsWith('logo.url')) {
      if (a == null && b == null) return diffs
      if (!logosMatchOfficial(a, b)) {
        diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`)
      }
      return diffs
    }
    if (path.endsWith('.logo') && a == null && b == null) {
      return diffs
    }
    if (path.includes('protectionInfo') && a == null && b == null) {
      return diffs
    }
    if (path.includes('feeData') && a == null && b == null) {
      return diffs
    }
    if (path.includes('address')) {
      const na = a == null ? null : String(a).toLowerCase()
      const nb = b == null ? null : String(b).toLowerCase()
      if (na !== nb) {
        diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`)
      }
      return diffs
    }
    if (!valuesEqual(a, b)) {
      diffs.push(`${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`)
    }
    return diffs
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length > 0 && b.length > 0) diffs.push(...diffShapes(a[0], b[0], `${path}[0]`))
    return diffs
  }
  const keysA = new Set(Object.keys(a))
  const keysB = new Set(Object.keys(b))
  for (const k of keysA) {
    if (!keysB.has(k)) diffs.push(`${path}: official has "${k}", local missing`)
  }
  for (const k of keysB) {
    if (!keysA.has(k)) diffs.push(`${path}: local has "${k}", official missing`)
  }
  for (const k of [...keysA].filter((k) => keysB.has(k))) {
    diffs.push(...diffShapes(a[k], b[k], `${path}.${k}`))
  }
  return diffs
}

function tokenFieldParity(o, l) {
  if (!o && !l) return { ok: true }
  if (!o || !l) return { ok: false, reason: 'missing on one side' }
  const checks = []
  if (o.symbol !== l.symbol) checks.push(`symbol ${o.symbol} vs ${l.symbol}`)
  if (o.standard !== l.standard) checks.push(`standard ${o.standard} vs ${l.standard}`)
  const oAddr = o.address == null ? null : String(o.address).toLowerCase()
  const lAddr = l.address == null ? null : String(l.address).toLowerCase()
  if (oAddr !== lAddr) checks.push(`address ${oAddr} vs ${lAddr}`)
  if (o.decimals !== l.decimals) checks.push(`decimals ${o.decimals} vs ${l.decimals}`)
  return { ok: checks.length === 0, reason: checks.join('; ') }
}

function graphqlHeaders(apiKey) {
  const headers = {
    'Content-Type': 'application/json',
    Origin: process.env.TOKEN_MARKET_UPSTREAM_ORIGIN ?? 'https://app.uniswap.org',
    'x-request-source': 'uniswap-web',
    'x-app-version': '0.0.0',
  }
  const key = (apiKey ?? process.env.UNISWAP_API_KEY ?? '').trim()
  if (key) headers['X-API-KEY'] = key
  return headers
}

async function postGraphql(url, label) {
  const res = await axios.post(
    url,
    {
      operationName: 'TokenProjects',
      query: TOKEN_PROJECTS_QUERY,
      variables: { contracts: CONTRACTS },
    },
    { headers: graphqlHeaders(), timeout: 60_000, validateStatus: () => true },
  )
  if (res.status !== 200) {
    throw new Error(`${label} HTTP ${res.status}: ${JSON.stringify(res.data).slice(0, 500)}`)
  }
  if (res.data?.errors?.length) {
    throw new Error(`${label} GraphQL errors: ${JSON.stringify(res.data.errors, null, 2)}`)
  }
  return res.data.data?.tokenProjects ?? []
}

async function fetchOfficialViaForwarder() {
  const { forwardMirroredInterfaceOperation } = await import(
    '../src/graphql/services/interfaceDataApiForwarder.ts'
  )
  const result = await forwardMirroredInterfaceOperation({
    documentRelativePath: 'queries.graphql',
    operationName: 'TokenProjects',
    variables: { contracts: CONTRACTS },
  })
  if (!result.ok) {
    throw new Error(`${result.status} ${result.message}`)
  }
  const projects = result.body?.data?.tokenProjects ?? result.body?.tokenProjects
  if (!Array.isArray(projects)) {
    throw new Error('unexpected forwarder body')
  }
  return projects
}

function loadJsonArray(filePath) {
  const raw = readFileSync(filePath, 'utf8')
  const json = JSON.parse(raw)
  if (Array.isArray(json)) return json
  if (json && typeof json === 'object' && Array.isArray(json.data)) return json.data
  throw new Error(`Not a tokenProjects array: ${filePath}`)
}

async function resolveOfficial() {
  const attempts = []

  const forwardEnabled =
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === 'true' ||
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === '1'
  if (forwardEnabled) {
    try {
      console.log('Official: interface forwarder…')
      const projects = await fetchOfficialViaForwarder()
      return { projects, source: 'forwarder' }
    } catch (e) {
      attempts.push(`forwarder: ${e instanceof Error ? e.message : e}`)
    }
  }

  try {
    console.log('Official: live', OFFICIAL_URL)
    const projects = await postGraphql(OFFICIAL_URL, 'official')
    return { projects, source: 'live' }
  } catch (e) {
    attempts.push(`live: ${e instanceof Error ? e.message : e}`)
  }

  const officialRef = resolveOfficialReferenceFixturePath()
  if (officialRef) {
    console.log('Official: bundled reference', officialRef)
    const { projects } = readTokenProjectsFixture(officialRef)
    return { projects, source: `reference:${officialRef}` }
  }

  const fixturePath = resolveTokenProjectsFixturePath()
  if (fixturePath) {
    console.log('Official: fixture', fixturePath)
    const { projects } = readTokenProjectsFixture(fixturePath)
    return { projects, source: `fixture:${fixturePath}` }
  }

  if (existsSync(TMP_OFFICIAL)) {
    console.log('Official: cache', TMP_OFFICIAL)
    return { projects: loadJsonArray(TMP_OFFICIAL), source: 'tmp-official' }
  }

  throw new Error(
    `No official data.\n${attempts
      .map((a) => `  - ${a}`)
      .join('\n')}\nRun: yarn workspace backend generate:tokenProjects-fixtures`,
  )
}

async function resolveLocal() {
  const skipHttp = process.env.TOKEN_PROJECTS_SKIP_LOCAL_HTTP === '1'
  if (!skipHttp) {
    try {
      console.log('Local: HTTP', LOCAL_URL)
      const projects = await postGraphql(LOCAL_URL, 'local')
      return { projects, source: 'http' }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      console.warn('Local HTTP failed:', msg)
      if (e?.code === 'ECONNREFUSED' || msg.includes('ECONNREFUSED')) {
        console.warn('  -> falling back to in-process queryTokenProjects (no :4000 required)')
      }
    }
  }

  try {
    console.log('Local: in-process queryTokenProjects…')
    const { queryTokenProjectsInProcess } = await import('./lib/queryTokenProjectsInProcess.ts')
    const projects = await queryTokenProjectsInProcess(CONTRACTS)
    return { projects, source: 'in-process' }
  } catch (e) {
    console.warn('In-process failed:', e instanceof Error ? e.message : e)
  }

  if (existsSync(TMP_LOCAL)) {
    console.log('Local: cache', TMP_LOCAL)
    return { projects: loadJsonArray(TMP_LOCAL), source: 'tmp-local' }
  }

  throw new Error(
    'No local data. Start backend on :4000, or ensure local JSON/data sources load in-process.\n' +
      '  yarn workspace backend dev   # optional HTTP path\n' +
      '  yarn workspace backend compare:tokenProjects   # uses service without HTTP',
  )
}

async function main() {
  let official = null
  let officialSource = null
  let officialError = null

  try {
    const resolved = await resolveOfficial()
    official = resolved.projects
    officialSource = resolved.source
    writeFileSync(TMP_OFFICIAL, JSON.stringify(official, null, 2))
    console.log('  -> saved', TMP_OFFICIAL)
  } catch (e) {
    officialError = e instanceof Error ? e.message : String(e)
    console.warn('Official unavailable:', officialError)
    console.warn('  Run: yarn workspace backend generate:tokenProjects-fixtures')
  }

  const { projects: local, source: localSource } = await resolveLocal()
  writeFileSync(TMP_LOCAL, JSON.stringify(local, null, 2))
  console.log('  -> saved', TMP_LOCAL, `(${localSource})`)

  console.log('\n=== Sources ===')
  console.log('official:', officialSource ?? 'n/a')
  console.log('local:   ', localSource)

  console.log('\n=== Count ===')
  console.log('official:', official?.length ?? 'n/a', '| local:', local.length)

  if (official) {
    const shapeDiffs = []
    if (official.length !== local.length) {
      shapeDiffs.push(`count: official ${official.length} vs local ${local.length}`)
    }
    const offAligned = alignProjectsToContracts(official, CONTRACTS)
    const locAligned = alignProjectsToContracts(local, CONTRACTS)
    const n = Math.min(offAligned.length, locAligned.length)
    for (let i = 0; i < n; i++) {
      const label = offAligned[i].label
      shapeDiffs.push(
        ...diffShapes(offAligned[i].project, locAligned[i].project, `tokenProjects[${label}]`),
      )
    }
    console.log('\n=== Project[0] shape ===')
    console.log('official:', shapeOf(official[0]))
    console.log('local:   ', shapeOf(local[0]))
    if (shapeDiffs.length) {
      console.log('\n=== Shape diffs (all projects) ===')
      shapeDiffs.slice(0, 60).forEach((d) => console.log(' -', d))
      if (shapeDiffs.length > 60) {
        console.log(` - ... and ${shapeDiffs.length - 60} more`)
      }
    } else {
      console.log('\n=== Shape: MATCH (all projects) ===')
    }

    const offQuick = pickQuickRow(official)
    const locQuick = pickQuickRow(local)
    console.log('\n=== Mainnet quick row (ETH, USDC, USDT, WBTC, WETH) ===')
    let mismatches = 0
    for (const key of ['ETH', 'USDC', 'USDT', 'WBTC', 'WETH']) {
      const o = summarizeToken(offQuick[key])
      const l = summarizeToken(locQuick[key])
      const { ok, reason } = tokenFieldParity(o, l)
      console.log(`\n[${key}] ${ok ? 'OK' : 'MISMATCH: ' + reason}`)
      console.log('  official:', JSON.stringify(o))
      console.log('  local:   ', JSON.stringify(l))
      const offProj = official.find((p) =>
        p?.tokens?.some((t) => t?.symbol === key && t?.chain === 'ETHEREUM'),
      )
      const locProj = local.find((p) =>
        p?.tokens?.some((t) => t?.symbol === key && t?.chain === 'ETHEREUM'),
      )
      if (key !== 'ETH') {
        const offLogo = normalizeLogoUrlForCompare(offProj?.logo?.url)
        const locLogo = normalizeLogoUrlForCompare(locProj?.logo?.url)
        console.log('  official logo:', offLogo)
        console.log('  local logo:   ', locLogo)
        if (offLogo && locLogo && !logosMatchOfficial(offProj?.logo?.url, locProj?.logo?.url)) {
          console.log('  logo parity: MISMATCH (expected same upstream CDN asset)')
          mismatches++
        }
        if (locLogo.includes('trustwallet') && !offLogo.includes('trustwallet')) {
          console.log('  logo parity: MISMATCH (local trustwallet but official uses different CDN)')
          mismatches++
        }
      }
      if (!ok) mismatches++
    }
    const missingLocal = MAINNET_QUICK.filter(({ key }) => !locQuick[key]).map(({ key }) => key)
    if (missingLocal.length) {
      console.log('\nMissing on local:', missingLocal.join(', '))
      mismatches++
    }
    process.exit(mismatches > 0 || shapeDiffs.length > 0 ? 1 : 0)
  }

  const locQuick = pickQuickRow(local)
  console.log('\n=== Local mainnet quick row (official unavailable) ===')
  for (const key of ['ETH', 'USDC', 'USDT', 'WBTC', 'WETH']) {
    console.log(`[${key}]`, JSON.stringify(summarizeToken(locQuick[key])))
  }
  process.exit(officialError ? 2 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
