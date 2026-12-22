#!/usr/bin/env node
/**
 * Mini-portfolio Cypress harness: upstream fork Anvil (:9545) → run specs.
 *
 * Requires `yarn start` (or equivalent) already serving the app unless specs only need Hardhat.
 */
import net from 'node:net'
import { spawn } from 'node:child_process'
import { CYPRESS_HARDHAT_PORT, DEFAULT_UPSTREAM_RPC, applyHardhatForkEnv } from './cypress-env.mjs'
import { ensureUpstreamForkRpc } from './ensure-upstream-fork.mjs'
import { runCypressScript } from './cypress-paths.mjs'

function isPortFree(host, port) {
  return new Promise((resolve) => {
    const server = net.createServer()
    server.once('error', () => resolve(false))
    server.listen({ host, port, exclusive: true }, () => {
      server.close(() => resolve(true))
    })
  })
}

async function main() {
  const args = process.argv.slice(2)
  const rpcUrl = process.env.CYPRESS_UPSTREAM_RPC_URL || DEFAULT_UPSTREAM_RPC

  if (!(await isPortFree('127.0.0.1', CYPRESS_HARDHAT_PORT))) {
    throw new Error(
      `Port ${CYPRESS_HARDHAT_PORT} is already in use. Stop stale node/anvil process, then retry.`,
    )
  }

  const autoStartedPid = await ensureUpstreamForkRpc(rpcUrl)
  if (autoStartedPid) {
    process.stderr.write(`[cypress-mini-portfolio] started upstream anvil pid=${autoStartedPid} at ${rpcUrl}\n`)
  } else {
    process.stderr.write(`[cypress-mini-portfolio] reusing upstream rpc: ${rpcUrl}\n`)
  }

  const env = applyHardhatForkEnv(
    {
      ...process.env,
      ETH_RPC_URL: rpcUrl,
      MAINNET_RPC_URL: rpcUrl,
    },
    rpcUrl,
  )

  const child = spawn(process.execPath, [runCypressScript, 'run', ...args], {
    stdio: 'inherit',
    shell: false,
    env,
  })

  child.on('exit', (code) => process.exit(code ?? 1))
}

main().catch((err) => {
  process.stderr.write(`[cypress-mini-portfolio] ${err instanceof Error ? err.message : err}\n`)
  process.exit(1)
})
