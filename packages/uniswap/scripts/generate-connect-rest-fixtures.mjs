#!/usr/bin/env node
/**
 * Pull ConnectRPC GET responses from the official v2 gateway (same wire format as
 * `packages/uniswap/src/data/rest/base.ts` + `apps/web` dev `setupProxy.js` /v2 → backend/production).
 *
 * Query shape matches `generate-sitemap.js` / backend handlers:
 *   ?connect=v1&encoding=json&message=<encodeURIComponent(JSON.stringify(message))>
 *
 * Usage (repo root):
 *   yarn workspace uniswap generate:connect-rest-fixtures
 *   yarn workspace uniswap generate:connect-rest-fixtures -- --all
 *   yarn workspace uniswap generate:connect-rest-fixtures -- --pools
 *   yarn workspace uniswap generate:connect-rest-fixtures -- --explore-only
 *   yarn workspace uniswap generate:connect-rest-fixtures -- --pools-only
 *
 * Env (optional):
 *   CONNECT_REST_FIXTURE_BASE_URL        default https://interface.gateway.uniswap.org (Explore 等)
 *   CONNECT_REST_FIXTURE_POOLS_BASE_URL  optional override for manifest `group: "pools"` only
 *     — 未设且 BASE_URL 仍为默认官方网关时，pools 自动使用 http://localhost:4000（官方对 PoolsService 常 HTTP 403 Missing Authentication Token）
 *   CONNECT_REST_FIXTURE_ORIGIN     default https://app.uniswap.org
 *   CONNECT_REST_FIXTURE_AUTH_BEARER            optional bearer for all official requests
 *   CONNECT_REST_FIXTURE_AUTH_HEADER_NAME       optional custom header name for all requests
 *   CONNECT_REST_FIXTURE_AUTH_HEADER_VALUE      optional custom header value for all requests
 *   CONNECT_REST_FIXTURE_POOLS_AUTH_BEARER      optional bearer override for pools requests
 *   CONNECT_REST_FIXTURE_POOLS_AUTH_HEADER_NAME optional custom header name override for pools
 *   CONNECT_REST_FIXTURE_POOLS_AUTH_HEADER_VALUE optional custom header value override for pools
 *   CONNECT_REST_FIXTURE_INCLUDE_ALL_NETWORKS=1  same as --all
 *   CONNECT_REST_FIXTURE_INCLUDE_POOLS=1           same as --pools (pools.v1 manifest `group: "pools"`)
 *
 * Manifest: packages/uniswap/src/data/rest/fixtures/connectRestFixtures.manifest.json
 * Output:   packages/uniswap/src/data/rest/fixtures/generated/*.json
 *            + `_fixture-index.json` (basename list for runtime Pools fixture selection)
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { resolveConnectRestFixtureOutFile } from './connectRestPoolsFixtureResolveOutFile.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgRoot = join(__dirname, '..')

function getRepoRoot() {
  let dir = pkgRoot
  for (let i = 0; i < 12; i++) {
    if (existsSync(join(dir, 'yarn.lock')) && existsSync(join(dir, 'packages'))) {
      return dir
    }
    const next = join(dir, '..')
    if (next === dir) {
      break
    }
    dir = next
  }
  return join(pkgRoot, '..', '..')
}

const repoRoot = getRepoRoot()
try {
  const require = createRequire(import.meta.url)
  require('dotenv').config({ path: join(repoRoot, '.env.defaults'), override: false })
} catch {
  /* optional: monorepo root provides dotenv via apps/web */
}

const MANIFEST_PATH = join(pkgRoot, 'src/data/rest/fixtures/connectRestFixtures.manifest.json')
const OUT_DIR = join(pkgRoot, 'src/data/rest/fixtures/generated')

const DEFAULT_PUBLIC_GATEWAY = 'https://interface.gateway.uniswap.org'
const DEFAULT_POOLS_LOCAL_BASE = 'http://localhost:4000'

function resolveExploreBaseUrl() {
  const raw = (process.env.CONNECT_REST_FIXTURE_BASE_URL || '').trim()
  if (raw) {
    return raw.replace(/\/$/, '')
  }
  return DEFAULT_PUBLIC_GATEWAY
}

function resolvePoolsBaseUrl(exploreBase) {
  const raw = (process.env.CONNECT_REST_FIXTURE_POOLS_BASE_URL || '').trim()
  if (raw) {
    return raw.replace(/\/$/, '')
  }
  if (exploreBase === DEFAULT_PUBLIC_GATEWAY) {
    return DEFAULT_POOLS_LOCAL_BASE
  }
  return exploreBase
}

function resolveOrigin() {
  return (process.env.CONNECT_REST_FIXTURE_ORIGIN || '').trim() || 'https://app.uniswap.org'
}

function resolveAuthConfig() {
  const common = {
    bearer: (process.env.CONNECT_REST_FIXTURE_AUTH_BEARER || '').trim(),
    headerName: (process.env.CONNECT_REST_FIXTURE_AUTH_HEADER_NAME || '').trim(),
    headerValue: (process.env.CONNECT_REST_FIXTURE_AUTH_HEADER_VALUE || '').trim(),
  }
  const pools = {
    bearer: (process.env.CONNECT_REST_FIXTURE_POOLS_AUTH_BEARER || '').trim() || common.bearer,
    headerName:
      (process.env.CONNECT_REST_FIXTURE_POOLS_AUTH_HEADER_NAME || '').trim() || common.headerName,
    headerValue:
      (process.env.CONNECT_REST_FIXTURE_POOLS_AUTH_HEADER_VALUE || '').trim() || common.headerValue,
  }
  return { common, pools }
}

function buildUrl(baseUrl, path, message) {
  const q = new URLSearchParams({
    connect: 'v1',
    encoding: 'json',
    message: JSON.stringify(message),
  })
  const pathClean = path.startsWith('/') ? path : `/${path}`
  return `${baseUrl}${pathClean}?${q.toString()}`
}

async function fetchConnectJson(url, origin, auth = {}) {
  const headers = {
    accept: '*/*',
    origin,
    'content-type': 'application/json',
  }
  if (auth.bearer) {
    headers.Authorization = `Bearer ${auth.bearer}`
  }
  if (auth.headerName && auth.headerValue) {
    headers[auth.headerName] = auth.headerValue
  }
  const res = await fetch(url, {
    method: 'GET',
    headers,
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${text.slice(0, 800)}`)
  }
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`Non-JSON response (${text.slice(0, 200)}…)`)
  }
}

function parseArgs(argv) {
  let includeAll = process.env.CONNECT_REST_FIXTURE_INCLUDE_ALL_NETWORKS === '1'
  let includePools = process.env.CONNECT_REST_FIXTURE_INCLUDE_POOLS === '1'
  let exploreOnly = process.env.CONNECT_REST_FIXTURE_EXPLORE_ONLY === '1'
  let poolsOnly = process.env.CONNECT_REST_FIXTURE_POOLS_ONLY === '1'
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--all') {
      includeAll = true
    }
    if (argv[i] === '--pools') {
      includePools = true
    }
    if (argv[i] === '--explore-only') {
      exploreOnly = true
    }
    if (argv[i] === '--pools-only') {
      poolsOnly = true
    }
  }
  if (exploreOnly && poolsOnly) {
    console.warn(
      '[generate-connect-rest-fixtures] both --explore-only and --pools-only: using --pools-only (pools manifest rows only)',
    )
    exploreOnly = false
  }
  return { includeAll, includePools, exploreOnly, poolsOnly }
}

function shouldFetchEntry(entry, { includeAll, includePools, exploreOnly, poolsOnly }) {
  if (poolsOnly) {
    return entry.group === 'pools'
  }
  if (exploreOnly) {
    if (entry.group === 'pools') {
      return false
    }
    return entry.enabled === true || includeAll
  }
  if (entry.group === 'pools') {
    return includePools
  }
  return entry.enabled === true || includeAll
}

async function main() {
  const flags = parseArgs(process.argv)
  const { includeAll, includePools, exploreOnly, poolsOnly } = flags
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const exploreBaseUrl = resolveExploreBaseUrl()
  const poolsBaseUrl = resolvePoolsBaseUrl(exploreBaseUrl)
  const origin = resolveOrigin()
  const auth = resolveAuthConfig()

  mkdirSync(OUT_DIR, { recursive: true })

  console.log('[generate-connect-rest-fixtures] exploreBaseUrl:', exploreBaseUrl)
  console.log('[generate-connect-rest-fixtures] poolsBaseUrl:', poolsBaseUrl)
  if (poolsBaseUrl !== exploreBaseUrl) {
    console.log(
      '[generate-connect-rest-fixtures] note: pools use a different base (official gateway often 403 on PoolsService); override with CONNECT_REST_FIXTURE_POOLS_BASE_URL',
    )
  }
  console.log('[generate-connect-rest-fixtures] origin:', origin)
  console.log('[generate-connect-rest-fixtures] includeAll:', includeAll)
  console.log('[generate-connect-rest-fixtures] includePools:', includePools)
  console.log('[generate-connect-rest-fixtures] exploreOnly:', exploreOnly)
  console.log('[generate-connect-rest-fixtures] poolsOnly:', poolsOnly)
  console.log(
    '[generate-connect-rest-fixtures] auth:',
    `common=${
      auth.common.bearer || (auth.common.headerName && auth.common.headerValue) ? 'on' : 'off'
    },`,
    `pools=${
      auth.pools.bearer || (auth.pools.headerName && auth.pools.headerValue) ? 'on' : 'off'
    }`,
  )

  const generatedAt = new Date().toISOString()
  let ok = 0
  let skipped = 0
  const writtenFiles = []

  for (const entry of manifest.entries) {
    const enabled = shouldFetchEntry(entry, flags)
    if (!enabled) {
      console.log(`[generate-connect-rest-fixtures] skip (disabled): ${entry.id}`)
      skipped++
      continue
    }

    const entryBase = entry.group === 'pools' ? poolsBaseUrl : exploreBaseUrl
    const url = buildUrl(entryBase, entry.path, entry.message)
    console.log(`[generate-connect-rest-fixtures] fetch ${entry.id} … (${entryBase})`)
    let body
    try {
      const authForEntry = entry.group === 'pools' ? auth.pools : auth.common
      body = await fetchConnectJson(url, origin, authForEntry)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (
        entry.group === 'pools' &&
        (msg.includes('403') || msg.includes('ECONNREFUSED') || msg.includes('fetch failed'))
      ) {
        console.error(
          '[generate-connect-rest-fixtures] pools fetch failed — ensure backend is listening on',
          DEFAULT_POOLS_LOCAL_BASE,
          '(yarn dev / BACKEND_PORT), or set CONNECT_REST_FIXTURE_POOLS_BASE_URL to a reachable Connect /v2 host.',
        )
      }
      throw e
    }
    const payload = {
      _meta: {
        generatedAt,
        fixtureId: entry.id,
        source: entryBase,
        path: entry.path,
        message: entry.message,
      },
      data: body,
    }
    const outFile = resolveConnectRestFixtureOutFile(entry)
    const outPath = join(OUT_DIR, outFile)
    writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
    writtenFiles.push(outFile)
    console.log(`[generate-connect-rest-fixtures] wrote ${outPath}`)
    ok++
  }

  const indexPath = join(OUT_DIR, '_fixture-index.json')
  writeFileSync(
    indexPath,
    `${JSON.stringify({ version: 1, files: writtenFiles }, null, 2)}\n`,
    'utf8',
  )
  console.log(`[generate-connect-rest-fixtures] wrote ${indexPath} (${writtenFiles.length} files)`)

  console.log(`[generate-connect-rest-fixtures] done: ${ok} written, ${skipped} skipped`)
}

main().catch((e) => {
  console.error('[generate-connect-rest-fixtures] failed:', e?.message || e)
  process.exit(1)
})
