#!/usr/bin/env node
/**
 * Copy mainnet WETH bridgeInfo from packages/token-list-bridge-utils/INPUT_URL/tokens.uniswap.json
 * into packages/default-token-list/src/tokens/mainnet.json (sole L1 source).
 *
 * Usage (repo root):
 *   node packages/default-token-list/scripts/sync-mainnet-weth-bridgeInfo.mjs
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const pkgDir = join(__dirname, '..')
const officialPath = join(
  pkgDir,
  '..',
  'token-list-bridge-utils',
  'INPUT_URL',
  'tokens.uniswap.json',
)
const mainnetPath = join(pkgDir, 'src', 'tokens', 'mainnet.json')

const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

const official = JSON.parse(readFileSync(officialPath, 'utf8'))
const mainnetTokens = JSON.parse(readFileSync(mainnetPath, 'utf8'))

const officialWeth = official.tokens.find(
  (t) =>
    t.chainId === 1 &&
    String(t.address).toLowerCase() === WETH_MAINNET,
)
if (!officialWeth?.extensions?.bridgeInfo) {
  console.error('Official WETH (chainId 1) with bridgeInfo not found in', officialPath)
  process.exit(1)
}

const wethIndex = mainnetTokens.findIndex(
  (t) =>
    t.chainId === 1 &&
    String(t.address).toLowerCase() === WETH_MAINNET,
)
if (wethIndex < 0) {
  console.error('mainnet.json: WETH entry not found')
  process.exit(1)
}

mainnetTokens[wethIndex] = {
  ...mainnetTokens[wethIndex],
  extensions: {
    ...mainnetTokens[wethIndex].extensions,
    bridgeInfo: officialWeth.extensions.bridgeInfo,
  },
}

writeFileSync(mainnetPath, `${JSON.stringify(mainnetTokens, null, 2)}\n`, 'utf8')
const keys = Object.keys(officialWeth.extensions.bridgeInfo).sort(
  (a, b) => Number(a) - Number(b),
)
console.log('Synced mainnet WETH bridgeInfo:', keys.join(', '))
