#!/usr/bin/env node
/**
 * Emit integ shard -t patterns (one per line) for run-integ-shards.sh.
 *
 * - fine (default on win32/MSYS): one Hardhat-Fork `it` per shard — avoids EDR ACCESS_VIOLATION
 *   when the whole `+ Execute on Hardhat Fork` group runs in one Jest process on Windows.
 * - coarse: Uniswap CI-style group patterns (Linux/macOS).
 *
 * Usage: node scripts/gen-integ-shard-patterns.cjs [fine|coarse]
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.join(__dirname, '..')
const TEST = path.join(ROOT, 'test/integ/routers/alpha-router/alpha-router.integration.test.ts')

const modeArg = String(process.argv[2] || '').toLowerCase()
const isWin =
  process.platform === 'win32' ||
  /^msys|cygwin|mingw/i.test(String(process.env.OSTYPE || '')) ||
  Boolean(process.env.MSYSTEM)
const mode = modeArg === 'fine' || modeArg === 'coarse' ? modeArg : isWin ? 'fine' : 'coarse'

const lines = fs.readFileSync(TEST, 'utf8').split(/\n/)
const hhNames = []
for (let i = 717; i < 1587; i++) {
  const m = lines[i].match(/^\s*it\((['`])([^'`]+)\1/)
  if (m) hhNames.push(m[2])
}
const uniqueHh = [...new Set(hhNames)]

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const shards = []
for (const trade of ['0', '1']) {
  shards.push(`mainnet alpha - ${trade} * erc20 -> erc20`)
  if (mode === 'coarse') {
    shards.push(`mainnet alpha - ${trade} * \\+ Execute on Hardhat Fork`)
  } else {
    for (const name of uniqueHh) {
      shards.push(`alpha - ${trade} \\+ Execute on Hardhat Fork ${escRe(name)}$`)
    }
  }
  shards.push(`mainnet alpha - ${trade} * \\+ Simulate on Tenderly`)
}
shards.push('Mixed routes', 'external class tests')
for (const net of [
  'mainnet',
  'optimism',
  'arbitrum',
  'polygon',
  'sepolia',
  'celo',
  'bnb',
  'avalanche',
  'base',
  'blast',
  'zora',
  'zksync',
  'worldchain',
  'unichain',
  'monad testnet',
  'monad-mainnet',
  'soneium',
  'xlayer',
]) {
  shards.push(`quote for other networks * ${net}`)
}

process.stderr.write(`[gen-integ-shard-patterns] mode=${mode} count=${shards.length}\n`)
process.stdout.write(shards.join('\n') + '\n')
