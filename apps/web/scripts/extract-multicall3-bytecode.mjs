import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Extract Multicall3 deployedBytecode from the official-style integration helper
 * (inline hex in packages/uniswapx-sdk/integration/test/utils/multicall.ts — Uniswap/sdks)
 * into a JSON fixture outside `abis/` so typechain never sees non-ABI metadata.
 */
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const src = readFileSync(
  join(repoRoot, 'packages/uniswapx-sdk/integration/test/utils/multicall.ts'),
  'utf8',
)
const match = src.match(/"(0x6080604052[0-9a-fA-F]+)"/)
if (!match) {
  throw new Error('Multicall3 deployedBytecode not found in multicall.ts')
}
const outDir = join(repoRoot, 'packages/uniswapx-sdk/integration/fixtures')
mkdirSync(outDir, { recursive: true })
const outPath = join(outDir, 'multicall3.deployed.json')
writeFileSync(
  outPath,
  `${JSON.stringify(
    {
      address: '0xcA11bde05977b3631167028862bE2a173976CA11',
      deployedBytecode: match[1],
    },
    null,
    2,
  )}\n`,
)
console.log('[extract-multicall3-bytecode] wrote packages/uniswapx-sdk/integration/fixtures/multicall3.deployed.json')
