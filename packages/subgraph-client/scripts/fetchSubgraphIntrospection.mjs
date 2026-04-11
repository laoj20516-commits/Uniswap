#!/usr/bin/env node
/**
 * POST GraphQL introspection to each configured subgraph URL, write SDL + raw JSON under introspection/.
 *
 * Env (set any subset):
 *   SUBGRAPH_INTROSPECTION_URL_V2 / _V3 / _V4 / _VOLUME_MAINNET — POST endpoint (override; highest priority)
 *   If unset, falls back to backend-aligned URLs so schema matches runtime defaults:
 *     UNISWAP_V2_SUBGRAPH_URL, UNISWAP_V3_SUBGRAPH_URL, UNISWAP_V4_SUBGRAPH_URL, VOLUME_MAINNET_SUBGRAPH_URL
 * Optional auth (first match wins):
 *   SUBGRAPH_INTROSPECTION_AUTHORIZATION — full header value, e.g. "Bearer <token>"
 *   THE_GRAPH_GATEWAY_TOKEN — sent as Authorization: Bearer <token>
 *
 * Usage:
 *   cd packages/subgraph-client && node scripts/fetchSubgraphIntrospection.mjs
 *   yarn workspace @laotl5342/subgraph-client fetch-introspection
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildClientSchema, getIntrospectionQuery, printSchema } from 'graphql'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const pkgRoot = path.resolve(__dirname, '..')
const outDir = path.join(pkgRoot, 'introspection')

const JOBS = [
  {
    env: 'SUBGRAPH_INTROSPECTION_URL_V2',
    fallbackEnv: 'UNISWAP_V2_SUBGRAPH_URL',
    sdl: 'schema-v2.graphql',
    json: 'introspection-v2.json',
  },
  {
    env: 'SUBGRAPH_INTROSPECTION_URL_V3',
    fallbackEnv: 'UNISWAP_V3_SUBGRAPH_URL',
    sdl: 'schema-v3.graphql',
    json: 'introspection-v3.json',
  },
  {
    env: 'SUBGRAPH_INTROSPECTION_URL_V4',
    fallbackEnv: 'UNISWAP_V4_SUBGRAPH_URL',
    sdl: 'schema-v4.graphql',
    json: 'introspection-v4.json',
  },
  {
    env: 'SUBGRAPH_INTROSPECTION_URL_VOLUME_MAINNET',
    fallbackEnv: 'VOLUME_MAINNET_SUBGRAPH_URL',
    sdl: 'schema-volume-mainnet.graphql',
    json: 'introspection-volume-mainnet.json',
  },
]

function resolveUrl(job) {
  const primary = process.env[job.env]?.trim()
  if (primary) return { url: primary, source: job.env }
  const fb = process.env[job.fallbackEnv]?.trim()
  if (fb) return { url: fb, source: `${job.env} (fallback ← ${job.fallbackEnv})` }
  return { url: '', source: '' }
}

function authHeader() {
  const full = process.env.SUBGRAPH_INTROSPECTION_AUTHORIZATION?.trim()
  if (full) return full
  const token = process.env.THE_GRAPH_GATEWAY_TOKEN?.trim()
  if (token) return `Bearer ${token}`
  return undefined
}

async function fetchOne(url, label) {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  const auth = authHeader()
  if (auth) headers.Authorization = auth

  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: getIntrospectionQuery() }),
  })

  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    throw new Error(`${label}: non-JSON response (${res.status}): ${text.slice(0, 200)}`)
  }

  if (!res.ok) {
    throw new Error(`${label}: HTTP ${res.status} ${JSON.stringify(body)}`)
  }
  if (body.errors?.length) {
    throw new Error(`${label}: GraphQL errors: ${JSON.stringify(body.errors)}`)
  }
  if (!body.data) {
    throw new Error(`${label}: missing data in introspection response`)
  }

  const schema = buildClientSchema(body.data)
  const sdl = printSchema(schema)
  return { sdl, json: body }
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  let ran = 0
  for (const job of JOBS) {
    const { url, source } = resolveUrl(job)
    if (!url) {
      console.warn(`[skip] ${job.sdl}: set ${job.env} or ${job.fallbackEnv}`)
      continue
    }
    console.log(`[fetch] ${source} → ${job.sdl}`)
    const { sdl, json } = await fetchOne(url, source)
    fs.writeFileSync(path.join(outDir, job.sdl), sdl, 'utf8')
    fs.writeFileSync(path.join(outDir, job.json), JSON.stringify(json, null, 2), 'utf8')
    ran += 1
  }
  if (ran === 0) {
    console.warn(
      'No URLs resolved. Set SUBGRAPH_INTROSPECTION_URL_* and/or UNISWAP_V2/V3/V4_SUBGRAPH_URL, VOLUME_MAINNET_SUBGRAPH_URL (same POST endpoints the backend uses).',
    )
    process.exitCode = 0
    return
  }
  console.log(`✅ Wrote ${ran} schema(s) to ${outDir}`)
  console.log('   Next: yarn workspace @laotl5342/subgraph-client codegen')
  console.log(
    '   If codegen fails: open the SAME URL in GraphiQL — field exists there → fix src/operations; missing there → change URL / deployment. Introspection SDL is merged with query-root-v*-protocol-query-extend.graphql (see packages/subgraph-client/codegen.ts).',
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
