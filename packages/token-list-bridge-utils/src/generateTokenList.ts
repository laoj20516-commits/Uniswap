/**
 * Generate token list JSON with full bridgeInfo for L2 chains.
 *
 * Uses chainify() to:
 * 1. Load L1 token list (from INPUT_URL or INPUT_PATH)
 * 2. Build bridgeInfo for supported L2 chains (Polygon, Arbitrum, Optimism, Celo, BNB, Avalanche, Base, Unichain, Soneium, Monad)
 * 3. Merge and verify extensions, write to OUTPUT_PATH
 *
 * Env:
 *   SKIP_CHAINIFY=1 — skip RPC/chainify, write L1 list only (no bridgeInfo). Use when RPC is flaky or offline.
 *   INPUT_PATH, INPUT_URL (optional), OUTPUT_PATH (optional)
 *
 * On chainify failure (e.g. RPC ECONNRESET or CALL_EXCEPTION), falls back to writing L1 list only and exits 0.
 */

import { loadMonorepoEnvDefaultsFromDisk } from './loadMonorepoEnvDefaults.js'

loadMonorepoEnvDefaultsFromDisk()
import { writeFileSync, mkdirSync, existsSync } from 'fs'
import { dirname, resolve, isAbsolute } from 'path'
import { fileURLToPath } from 'url'
import { chainify} from './index.js'
import { syncLocalMappingsFromTokenList } from './syncLocalMappings.js'
import { ChainId } from './constants/chainId.js'
import { getTokenListObjFromLocalPath } from './utils.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const DEFAULT_OUTPUT_PATH = resolve(__dirname, '../output/tokenlist-with-bridgeinfo.json')

/** When L1 source is a URL and the request fails, use this package output as the only fallback. */
const OUTPUT_TOKENLIST_FALLBACK = resolve(__dirname, '../output/tokenlist.json')

/** Path for the L1-only list (chainId === 1). */
const L1_LIST_PATH = resolve(__dirname, '../output/l1.json')

/** Monorepo root (directory containing packages/), so INPUT_PATH can be relative to repo root. */
const WORKSPACE_ROOT = resolve(__dirname, '../../..')

const SKIP_CHAINIFY =
  process.env.SKIP_CHAINIFY === '1' || process.env.SKIP_CHAINIFY === 'true'

function getInput(): string {
  const input = process.env.INPUT_PATH || ''
  if (!input) {
    throw new Error('INPUT_PATH is required')
  }
  return input
}

/** Resolve input to an absolute path when it's a local path (not a URL). */
function resolveInputPath(input: string): string {
  if (input.startsWith('http://') || input.startsWith('https://')) {
    return input
  }
  return isAbsolute(input) ? input : resolve(WORKSPACE_ROOT, input)
}

function getOutputPath(): string {
  const out = process.env.OUTPUT_PATH
  return out ? resolve(out) : DEFAULT_OUTPUT_PATH
}

async function main(): Promise<void> {
  console.log('Token list bridge utils – generating chainified list with bridgeInfo\n')

  const input = getInput()
  const resolvedInput = resolveInputPath(input)
  const outputPath = getOutputPath()

  console.log('   Input:', input)
  if (resolvedInput !== input) {
    console.log('   Resolved:', resolvedInput)
  }
  console.log('   Output:', outputPath)
  if (SKIP_CHAINIFY) {
    console.log('   SKIP_CHAINIFY=1: skipping chainify (L1 list only).\n')
  }
  console.log('')

  const outputDir = dirname(outputPath)
  if (!existsSync(outputDir)) {
    mkdirSync(outputDir, { recursive: true })
    console.log('   Created output directory:', outputDir)
  }

  let tokenList: Awaited<ReturnType<typeof chainify>>

  async function loadL1List(): Promise<Awaited<ReturnType<typeof chainify>>> {
    try {
      return await getTokenListObjFromLocalPath(resolvedInput)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const isUrl = input.startsWith('http://') || input.startsWith('https://')
      if (isUrl && existsSync(OUTPUT_TOKENLIST_FALLBACK)) {
        console.warn('   ⚠ Failed to fetch L1 from URL, using local:', OUTPUT_TOKENLIST_FALLBACK)
        try {
          return await getTokenListObjFromLocalPath(OUTPUT_TOKENLIST_FALLBACK)
        } catch (e2) {
          console.error('❌ Failed to load output/tokenlist.json:', e2 instanceof Error ? e2.message : e2)
          process.exit(1)
        }
      }
      console.error('❌ Failed to load L1 list from', input + ':', msg)
      console.error('   Tip: If the URL is unreachable, ensure output/tokenlist.json exists.')
      process.exit(1)
    }
  }

  if (SKIP_CHAINIFY) {
    tokenList = await loadL1List()
  } else {
    try {
      tokenList = await chainify(resolvedInput)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const isRpcOrRevert =
        /CALL_EXCEPTION|ECONNRESET|SERVER_ERROR|NETWORK_ERROR|timeout|revert/i.test(msg)
      if (isRpcOrRevert) {
        console.warn('   ⚠ chainify failed (RPC/revert), writing L1 list only:', msg.slice(0, 120) + '...')
        tokenList = await loadL1List()
      } else {
        console.error('❌ Error:', msg)
        process.exit(1)
      }
    }
  }

  writeFileSync(outputPath, JSON.stringify(tokenList, null, 2), 'utf-8')

  const l1TokenList = {
    ...tokenList,
    tokens: tokenList.tokens?.filter((t) => t.chainId === ChainId.MAINNET) ?? [],
  }
  writeFileSync(L1_LIST_PATH, JSON.stringify(l1TokenList, null, 2), 'utf-8')
  console.log('   Wrote L1 list (l1.json):', L1_LIST_PATH)

  syncLocalMappingsFromTokenList(tokenList)
  console.log('   Synced local_mappings from tokenlist.')

  const tokenCount = tokenList.tokens?.length ?? 0
  const withBridgeInfo =
    tokenList.tokens?.filter((t) => t.extensions?.bridgeInfo)?.length ?? 0
  const chainIds = [...new Set(tokenList.tokens?.map((t) => t.chainId) ?? [])].sort((a, b) => a - b)

  console.log('   Tokens:', tokenCount)
  console.log('   With bridgeInfo:', withBridgeInfo)
  console.log('   Chain IDs:', chainIds.join(', '))
  console.log('\n✅ Done.\n')
}

main()
