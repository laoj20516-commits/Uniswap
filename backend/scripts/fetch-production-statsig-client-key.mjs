#!/usr/bin/env node
/**
 * Resolve Uniswap Interface Statsig Client SDK Key for local /api/gating parity.
 *
 * Sources (first match wins):
 * 1. Scan https://app.uniswap.org Vite bundle for `statsigApiKey:…??"client-…"` (production default)
 * 2. Scan https://app.uniswap.org Vite bundle for `statsigApiKey:…??"client-…"` (production default)
 *
 * Note: production gateway does not expose GET sdk-config; validation uses POST initialize.
 *
 * Usage:
 *   node backend/scripts/fetch-production-statsig-client-key.mjs
 *   node backend/scripts/fetch-production-statsig-client-key.mjs --write-env
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')

const CLIENT_KEY_RE = /client-[A-Za-z0-9_-]{20,}/g
const STATSIG_DEFAULT_RE = /statsigApiKey:[^"']*["'](client-[A-Za-z0-9_-]{20,})["']/g
const GATING_INIT = 'https://gating.interface.gateway.uniswap.org/v1/statsig-proxy/initialize'

const PRIVY_CLIENT_ID_PREFIX = 'client-WY6WiUk8' // production bundle: privyClientId, not Statsig

async function validateStatsigClientKey(key) {
  try {
    const res = await fetch(GATING_INIT, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'statsig-api-key': key,
        'statsig-sdk-type': 'react-client',
        origin: 'https://app.uniswap.org',
      },
      body: JSON.stringify({
        user: { userID: 'local-parity-probe', statsigEnvironment: { tier: 'development' } },
        hash: 'djb2',
      }),
    })
    if (!res.ok) {
      return { ok: false, error: `${res.status} ${(await res.text()).slice(0, 120)}` }
    }
    const json = await res.json()
    if (json?.feature_gates || json?.dynamic_configs || json?.has_updates !== undefined) {
      return { ok: true }
    }
    return { ok: false, error: 'unexpected initialize response shape' }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

async function tryAppUniswapViteBundle() {
  try {
    const html = await (
      await fetch('https://app.uniswap.org', { headers: { 'User-Agent': 'Mozilla/5.0' } })
    ).text()
    const assetPaths = [...html.matchAll(/(?:src|href)=["'](\/assets\/index-[^"']+\.js)["']/g)].map(
      (m) => m[1],
    )
    if (!assetPaths.length) {
      return { source: 'app.uniswap.org-vite-bundle', error: 'no /assets/index-*.js in HTML' }
    }

    const candidates = new Set()
    for (const rel of assetPaths.slice(0, 3)) {
      const js = await (await fetch(`https://app.uniswap.org${rel}`)).text()
      for (const m of js.matchAll(STATSIG_DEFAULT_RE)) {
        candidates.add(m[1])
      }
      for (const m of js.matchAll(CLIENT_KEY_RE)) {
        const k = m[0]
        if (k.startsWith(PRIVY_CLIENT_ID_PREFIX)) continue
        if (k.includes('jest') || k.includes('0000000') || k === 'client-uniswap-interface')
          continue
        candidates.add(k)
      }
    }

    for (const key of candidates) {
      const validation = await validateStatsigClientKey(key)
      if (validation.ok) {
        return { source: 'app.uniswap.org-vite-bundle', key }
      }
    }

    return {
      source: 'app.uniswap.org-vite-bundle',
      error: candidates.size
        ? `found ${candidates.size} candidate key(s) but none passed initialize`
        : 'no statsigApiKey default in Vite bundle',
      candidates: [...candidates],
    }
  } catch (error) {
    return {
      source: 'app.uniswap.org-vite-bundle',
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

function upsertEnvFile(envPath, updates) {
  /** @type {string[]} */
  let lines = []
  if (fs.existsSync(envPath)) {
    lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/)
  } else {
    lines.push(
      '# Auto-generated / updated by backend/scripts/fetch-production-statsig-client-key.mjs',
    )
  }

  const stamp = `# statsig client key refreshed ${new Date().toISOString()}`
  if (!lines.some((l) => l.startsWith('# statsig client key refreshed'))) {
    lines.push(stamp)
  } else {
    lines = lines.map((l) => (l.startsWith('# statsig client key refreshed') ? stamp : l))
  }

  for (const [key, value] of Object.entries(updates)) {
    const prefix = `${key}=`
    const idx = lines.findIndex((l) => l.trim().startsWith(prefix))
    if (idx >= 0) {
      lines[idx] = `${key}=${value}`
    } else {
      lines.push(`${key}=${value}`)
    }
  }

  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop()
  }
  fs.writeFileSync(envPath, `${lines.join('\n')}\n`, 'utf8')
  return envPath
}

async function main() {
  const writeEnv = process.argv.includes('--write-env')
  const attempts = [await tryAppUniswapViteBundle()]
  const hit = attempts.find((a) => a.key)

  console.log(JSON.stringify({ attempts, resolved: hit ?? null }, null, 2))

  if (!hit?.key) {
    console.error(
      '\nCould not auto-resolve production Statsig Client SDK Key. Options:\n' +
        '  1. Paste key from Statsig console into .env.local (see config/env/local-production-parity.example)\n' +
        '  2. Use local statsig router: STATSIG_PROXY_URL_OVERRIDE=/v1/statsig-proxy (no key needed)\n',
    )
    process.exit(1)
  }

  console.log(`\nResolved key (${hit.source}): ${hit.key}`)

  if (writeEnv) {
    const p = upsertEnvFile(path.join(repoRoot, '.env.local'), {
      REACT_APP_STATSIG_API_KEY: hit.key,
      STATSIG_API_KEY: hit.key,
    })
    console.log(`Wrote ${p}`)
    console.log('Restart yarn dev — loadRepoEnvDefaults loads .env.local after .env.defaults.')
  } else {
    console.log('\nAdd to gitignored .env.local:')
    console.log(`REACT_APP_STATSIG_API_KEY=${hit.key}`)
    console.log(`STATSIG_API_KEY=${hit.key}`)
    console.log(
      '\nOr run: node backend/scripts/fetch-production-statsig-client-key.mjs --write-env',
    )
  }
}

void main()
