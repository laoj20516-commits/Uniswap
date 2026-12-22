'use strict'

/**
 * Wait for Playwright-aligned Anvil readiness before routing-api Hardhat E2E:
 * 1) GET http://127.0.0.1:18545/ready  (prepare done)
 * 2) POST eth_blockNumber on REACT_APP_LOCAL_ANVIL_RPC_1
 *
 * Skip: SKIP_E2E_ANVIL_WAIT=1 or E2E_PREFER_LOCAL_ANVIL=0
 * @see apps/web/playwright/anvil-e2e-ready-server.mjs
 */
const path = require('path')
const { spawnSync } = require('child_process')
const pkgRoot = path.join(__dirname, '..')
require(path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs'))
const {
  resolveAnvilReadyUrl,
  resolveAnvilRpcUrl,
  httpGetOkSync,
  ethBlockNumberSync,
} = require(path.join(pkgRoot, 'test', 'mocha', 'localAnvilE2e.cjs'))

function sleep(ms) {
  spawnSync(process.execPath, ['-e', `setTimeout(()=>{},${Number(ms)||1000})`], {
    stdio: 'ignore',
  })
}

function main() {
  if (process.env.SKIP_E2E_ANVIL_WAIT === '1' || process.env.SKIP_E2E_ANVIL_WAIT === 'true') {
    process.stderr.write('[wait-for-local-anvil] skip (SKIP_E2E_ANVIL_WAIT)\n')
    process.exit(0)
  }
  if (process.env.E2E_PREFER_LOCAL_ANVIL === '0' || process.env.E2E_PREFER_LOCAL_ANVIL === 'false') {
    process.stderr.write('[wait-for-local-anvil] skip (E2E_PREFER_LOCAL_ANVIL=0)\n')
    process.exit(0)
  }

  const readyUrl = resolveAnvilReadyUrl()
  const rpcUrl = resolveAnvilRpcUrl()
  const timeoutMs = Number(process.env.E2E_ANVIL_WAIT_TIMEOUT_MS || 180000)
  const intervalMs = Number(process.env.E2E_ANVIL_WAIT_MS || 1000)
  const deadline = Date.now() + timeoutMs

  process.stderr.write(`[wait-for-local-anvil] waiting for ${readyUrl} + ${rpcUrl} eth_blockNumber…\n`)

  while (Date.now() < deadline) {
    const ready = httpGetOkSync(readyUrl, 2000)
    const tip = ethBlockNumberSync(rpcUrl, 5000)
    if (ready && tip != null) {
      process.stderr.write(`[wait-for-local-anvil] ready tip=${tip}\n`)
      process.exit(0)
    }
    sleep(intervalMs)
  }

  process.stderr.write(
    `[wait-for-local-anvil] timeout after ${timeoutMs}ms — Anvil /ready or RPC not usable.\n` +
      `  Restart backend Anvil (yarn workspace backend dev) or: yarn workspace @uniswap/interface anvil:mainnet:pinned\n` +
      `  Then re-check: curl ${readyUrl}  and eth_blockNumber on ${rpcUrl}\n`,
  )
  process.exit(1)
}

main()
