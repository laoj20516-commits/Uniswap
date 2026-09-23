#!/usr/bin/env node
/**
 * Write remappings.txt for Hardhat (preprocessor) and Foundry.
 * Monorepo production path: vendored Solidity lives under lib/ (see docs/dependency-alignment.md).
 * Yarn may hoist @laotl5342/v2-core and v3-core into package node_modules only.
 */
const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')

const OZ5 =
  'lib/v4-periphery/lib/v4-core/lib/openzeppelin-contracts/contracts/'

/** Official UR e1848a7a: lib/ after sync-mainnet-libs, else workspace packages, else npm. */
function officialCorePrefix(dir) {
  const libContracts = path.join(ROOT, 'lib', dir, 'contracts')
  if (fs.existsSync(libContracts)) {
    return `lib/${dir}/`
  }
  const workspaceContracts = path.join(ROOT, '..', dir, 'contracts')
  if (fs.existsSync(workspaceContracts)) {
    return `../${dir}/`
  }
  const nmContracts = path.join(ROOT, 'node_modules', '@uniswap', dir, 'contracts')
  if (fs.existsSync(nmContracts)) {
    return `node_modules/@uniswap/${dir}/`
  }
  // Prefer lib/ so remappings stay stable; sync:mainnet / sync:libs should populate it.
  return `lib/${dir}/`
}

const v2Core = officialCorePrefix('v2-core')
const v3Core = officialCorePrefix('v3-core')

/** @type {[string, string][]} */
const REMAPPINGS = [
  ['@openzeppelin/contracts/', OZ5],
  ['solmate/', 'lib/solmate/'],
  ['@laotl5342/permit2/', 'lib/permit2/'],
  ['@laotl5342/v3-periphery/', 'lib/v3-periphery/'],
  ['@uniswap/v3-periphery/', 'lib/v3-periphery/'],
  ['@laotl5342/v2-core/', v2Core],
  ['@laotl5342/v3-core/', v3Core],
  ['forge-std/', 'lib/forge-std/src/'],
  ['@uniswap/v3-core/', v3Core],
  ['@uniswap/v2-core/', v2Core],
  ['@uniswap/v4-periphery/', 'lib/v4-periphery/'],
  ['@uniswap/v4-core/', 'lib/v4-periphery/lib/v4-core/'],
  ['permit2/', 'lib/permit2/'],
]

function main() {
  const lines = REMAPPINGS.map(([from, to]) => `${from}=${to}`)
  const out = path.join(ROOT, 'remappings.txt')
  fs.writeFileSync(out, `${lines.join('\n')}\n`, 'utf8')
  console.log(`[write-remappings] wrote ${path.relative(ROOT, out)} (${lines.length} entries)`)
}

main()
