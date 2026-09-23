#!/usr/bin/env node
/**
 * Sync official Uniswap hooklist registry into backend/data/hookList.registry.json.
 *
 * Usage:
 *   node backend/scripts/syncHookListRegistry.mjs
 *   HOOKLIST_UPSTREAM_URL=https://raw.githubusercontent.com/Uniswap/hooklist/main/registry.json node backend/scripts/syncHookListRegistry.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(__dirname, '..')
const outputPath = path.join(backendRoot, 'data', 'hookList.registry.json')
const upstreamUrl =
  process.env.HOOKLIST_UPSTREAM_URL?.trim() ||
  'https://raw.githubusercontent.com/Uniswap/hooklist/main/registry.json'

async function main() {
  const response = await fetch(upstreamUrl)
  if (!response.ok) {
    throw new Error(`Failed to fetch hooklist (${response.status}) from ${upstreamUrl}`)
  }
  const upstream = await response.json()
  const hooks = Array.isArray(upstream?.hooks) ? upstream.hooks : upstream
  if (!Array.isArray(hooks)) {
    throw new Error('Upstream hooklist payload missing hooks array')
  }

  const payload = {
    version: typeof upstream.version === 'number' ? upstream.version : 1,
    syncedAt: new Date().toISOString(),
    source: upstreamUrl,
    hooks,
  }

  fs.writeFileSync(outputPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  console.log(`Wrote ${hooks.length} hooks to ${outputPath}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
