#!/usr/bin/env node
/**
 * Refresh TokenProjects.mainnet-quick.official-reference.json from local GraphQL
 * (official-parity fields: display names + upstream logos). Run with backend up or in-process.
 *
 *   yarn workspace backend sync:official-reference-tokenProjects
 */
import { config } from 'dotenv'
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  CONTRACTS,
  OFFICIAL_REFERENCE_BASENAME,
  tokenProjectsFixtureId,
} from './fixtures/tokenProjectsFixtures.shared.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
config({ path: join(__dirname, '../../.env.defaults'), override: false })

async function fetchLocalProjects() {
  const LOCAL_URL = process.env.LOCAL_GRAPHQL_URL ?? 'http://127.0.0.1:4000/v1/graphql'
  try {
    const axios = (await import('axios')).default
    const { TOKEN_PROJECTS_QUERY } = await import('./fixtures/tokenProjectsFixtures.shared.mjs')
    const res = await axios.post(
      LOCAL_URL,
      {
        operationName: 'TokenProjects',
        query: TOKEN_PROJECTS_QUERY,
        variables: { contracts: CONTRACTS },
      },
      {
        headers: { 'Content-Type': 'application/json', Origin: 'https://app.uniswap.org' },
        timeout: 60_000,
        validateStatus: () => true,
      },
    )
    if (res.status === 200 && !res.data?.errors?.length) {
      return { projects: res.data.data?.tokenProjects ?? [], source: 'http' }
    }
  } catch {
    /* fall through */
  }
  const { queryTokenProjectsInProcess } = await import('./lib/queryTokenProjectsInProcess.ts')
  return { projects: await queryTokenProjectsInProcess(CONTRACTS), source: 'in-process' }
}

function normalizeForReference(projects) {
  return projects.map((p) => {
    if (!p) return p
    const logo = p.logo
      ? {
          id: p.logo.id,
          url: p.logo.url?.split('?')[0] ?? p.logo.url,
        }
      : p.logo
    const tokens = (p.tokens ?? []).map((t) => {
      if (!t) return t
      return {
        ...t,
        address:
          t.address == null
            ? null
            : typeof t.address === 'string'
            ? t.address.toLowerCase()
            : t.address,
      }
    })
    return { ...p, logo, tokens }
  })
}

const { projects, source } = await fetchLocalProjects()
const normalized = normalizeForReference(projects.filter(Boolean))
const outPath = join(__dirname, 'fixtures', OFFICIAL_REFERENCE_BASENAME)
const payload = {
  _meta: {
    generatedAt: new Date().toISOString(),
    fixtureId: tokenProjectsFixtureId({ contracts: CONTRACTS }),
    operationName: 'TokenProjects',
    source: `sync-from-local:${source}`,
    contracts: 'see tokenProjectsFixtures.shared.mjs CONTRACTS',
    note: 'Curated official reference; re-sync after parity logic or local data changes.',
  },
  data: normalized,
}
writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
console.log('Wrote', normalized.length, 'projects to', outPath, `(${source})`)
