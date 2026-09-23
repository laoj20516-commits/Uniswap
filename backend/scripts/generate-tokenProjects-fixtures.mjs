#!/usr/bin/env node
/**
 * Pull official TokenProjects snapshot into backend/scripts/fixtures/generated/
 * (same pattern as packages/uniswap generate:connect-rest-fixtures).
 *
 * Usage (repo root):
 *   yarn workspace backend generate:tokenProjects-fixtures
 *
 * Env: loads repo .env.defaults (INTERFACE_DATA_API_FORWARD_ENABLED, UNISWAP_API_KEY, …).
 */
import axios from 'axios'
import { config } from 'dotenv'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CONTRACTS,
  TOKEN_PROJECTS_QUERY,
  writeTokenProjectsFixture,
  writeTokenProjectsFixtureAlias,
} from './fixtures/tokenProjectsFixtures.shared.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = join(__dirname, '../..')
config({ path: join(repoRoot, '.env.defaults'), override: false })

const OFFICIAL_URL =
  (process.env.TOKEN_MARKET_UPSTREAM_GRAPHQL_URL || '').trim().replace(/\/$/, '') ||
  'https://graphql.interface.gateway.uniswap.org/v1/graphql'

async function fetchViaForwarder() {
  const { forwardMirroredInterfaceOperation } = await import(
    '../src/graphql/services/interfaceDataApiForwarder.ts'
  )
  const result = await forwardMirroredInterfaceOperation({
    documentRelativePath: 'queries.graphql',
    operationName: 'TokenProjects',
    variables: { contracts: CONTRACTS },
  })
  if (!result.ok) {
    throw new Error(`Forwarder: ${result.status} ${result.message}`)
  }
  const errors = result.body?.errors
  if (Array.isArray(errors) && errors.length > 0) {
    throw new Error(`Forwarder GraphQL errors: ${errors[0]?.message ?? JSON.stringify(errors[0])}`)
  }
  const projects = result.body?.data?.tokenProjects ?? result.body?.tokenProjects
  if (!Array.isArray(projects)) {
    throw new Error('Forwarder returned unexpected body shape (missing data.tokenProjects)')
  }
  return { projects, source: `forward:${OFFICIAL_URL}` }
}

async function fetchViaAxios() {
  const headers = {
    'Content-Type': 'application/json',
    Origin: process.env.TOKEN_MARKET_UPSTREAM_ORIGIN ?? 'https://app.uniswap.org',
    'x-request-source': 'uniswap-web',
    'x-app-version': '0.0.0',
  }
  const key = (process.env.UNISWAP_API_KEY ?? '').trim()
  if (key) {
    headers['X-API-KEY'] = key
  }
  const res = await axios.post(
    OFFICIAL_URL,
    {
      operationName: 'TokenProjects',
      query: TOKEN_PROJECTS_QUERY,
      variables: { contracts: CONTRACTS },
    },
    { headers, timeout: 60_000, validateStatus: () => true },
  )
  if (res.status !== 200) {
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(res.data).slice(0, 400)}`)
  }
  if (res.data?.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(res.data.errors)}`)
  }
  const projects = res.data?.data?.tokenProjects
  if (!Array.isArray(projects)) {
    throw new Error('Missing data.tokenProjects')
  }
  return { projects, source: `axios:${OFFICIAL_URL}` }
}

async function main() {
  let result
  const forwardEnabled =
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === 'true' ||
    process.env.INTERFACE_DATA_API_FORWARD_ENABLED === '1'

  if (forwardEnabled) {
    try {
      console.log('Fetching official via interface forwarder…')
      result = await fetchViaForwarder()
    } catch (e) {
      console.warn('Forwarder failed:', e instanceof Error ? e.message : e)
    }
  } else {
    console.warn(
      'INTERFACE_DATA_API_FORWARD_ENABLED is off — set true in .env.defaults or use UNISWAP_API_KEY for direct axios.',
    )
  }

  if (!result) {
    console.log('Fetching official via axios:', OFFICIAL_URL)
    result = await fetchViaAxios()
  }

  const hashed = writeTokenProjectsFixture(result.projects, { source: result.source })
  const alias = writeTokenProjectsFixtureAlias(result.projects, { source: result.source })
  console.log('Saved', result.projects.length, 'projects')
  console.log('  ', hashed)
  console.log('  ', alias)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
