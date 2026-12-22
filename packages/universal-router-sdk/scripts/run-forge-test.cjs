#!/usr/bin/env node
/**
 * Resolve archive FORK_URL, then run Foundry tests for UR SDK interop fixtures.
 */
const path = require('path')
const { spawnSync } = require('child_process')
const {
  resolveForkUrlAsync,
  installOutboundProxyDispatcher,
  UR_SDK_FORK_BLOCK,
} = require('./resolve-fork-env.cjs')

async function main() {
  installOutboundProxyDispatcher()
  const url = await resolveForkUrlAsync(UR_SDK_FORK_BLOCK)
  if (!url) {
    console.error('[ur-sdk] test:forge requires a reachable archive FORK_URL')
    process.exit(1)
  }
  process.env.FORK_URL = url
  const masked = url.replace(/\/v[23]\/[^/?#]+/gi, '/v*/***').replace(/quiknode\.pro\/[^/?#]+/gi, 'quiknode.pro/***')
  process.stderr.write(`[ur-sdk] FORK_URL=${masked}\n`)

  const result = spawnSync('forge', ['test', ...process.argv.slice(2)], {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
    env: process.env,
    shell: true,
  })
  process.exit(result.status ?? 1)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
