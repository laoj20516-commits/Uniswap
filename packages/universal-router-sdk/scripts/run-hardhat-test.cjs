#!/usr/bin/env node
/**
 * Resolve a working archive FORK_URL, then run Hardhat tests.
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
  if (url) {
    process.env.FORK_URL = url
    const masked = url.replace(/\/v[23]\/[^/?#]+/gi, '/v*/***').replace(/quiknode\.pro\/[^/?#]+/gi, 'quiknode.pro/***')
    process.stderr.write(`[ur-sdk] FORK_URL=${masked}\n`)
  } else {
    delete process.env.FORK_URL
    process.stderr.write('[ur-sdk] no reachable archive FORK_URL; Uniswap fork suite will skip\n')
  }

  process.env.TS_NODE_COMPILER_OPTIONS = '{"module":"commonjs"}'

  const yarnCmd = process.platform === 'win32' ? 'yarn.cmd' : 'yarn'
  const result = spawnSync(yarnCmd, ['hardhat', 'test', ...process.argv.slice(2)], {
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
