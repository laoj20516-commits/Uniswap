/**
 * Single pipeline: merge local /web mirrors (IPFS Uniswap default + CoinGecko all + SEC list) + optional
 * workspace `uniswap-default.tokenlist.json` → one TokenList → `chainify` → `backend/src/web/tokenlist.json`.
 *
 * Serves:
 * - GET /api/lists/default + localDataService / listsStore / swappableTokensService（与 TOKENLIST_JSON_PATH 默认路径一致）
 * - 与 apps/web `LOCAL_WEB_TOKEN_LIST_PATHS` 同源数据，避免「后端一条线、前端静态另一条线」
 *
 * Usage:
 *   yarn build:tokenlist
 *
 * 仅 chainify、不合并镜像（旧行为）:
 *   Bash: SKIP_MERGE_SOURCES=1 yarn build:tokenlist
 *   PowerShell: $env:SKIP_MERGE_SOURCES='1'; yarn build:tokenlist
 *   CMD: set SKIP_MERGE_SOURCES=1&& yarn build:tokenlist
 *
 * 合并后保留中间文件调试:
 *   Bash: DEBUG_MERGED_INPUT=1 yarn build:tokenlist
 *   PowerShell: $env:DEBUG_MERGED_INPUT='1'; yarn build:tokenlist
 *   CMD: set DEBUG_MERGED_INPUT=1&& yarn build:tokenlist
 */

import fs from 'fs'
import { getBackendWebDir } from '../utils/runtimePaths.js'
import { mergeWebMirrorTokenListsWithDefault } from './mergeWebMirrorTokenLists.js'
import { chainifyToFile, getChainifyInput, getChainifyOutputPath } from './generateChainifiedTokenList.js'

async function main(): Promise<void> {
  const skipMerge =
    process.env.SKIP_MERGE_SOURCES === '1' || process.env.SKIP_MERGE_SOURCES === 'true'
  const webDir = getBackendWebDir()
  const outputFile = getChainifyOutputPath()
  let input: string
  let mergedPath: string | null = null

  if (skipMerge) {
    console.log('🚀 chainify only (SKIP_MERGE_SOURCES)\n')
    input = getChainifyInput()
    console.log(`   Input: ${input}`)
  } else {
    console.log('🚀 Merge web mirrors + default package → chainify → tokenlist.json\n')
    const { mergedPath: mp, summaryLines, tokenCount } = mergeWebMirrorTokenListsWithDefault(webDir)
    mergedPath = mp
    for (const line of summaryLines) {
      console.log(`   ${line}`)
    }
    console.log(`   Unique tokens before chainify: ${tokenCount}`)
    input = mp
  }

  try {
    const { tokenCount, withBridge } = await chainifyToFile(input, outputFile)
    console.log(`   Output: ${outputFile}`)
    console.log(`   Tokens: ${tokenCount}, with bridgeInfo: ${withBridge}`)
  } catch (err) {
    console.error('❌ chainify failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  }

  if (mergedPath && process.env.DEBUG_MERGED_INPUT !== '1' && process.env.DEBUG_MERGED_INPUT !== 'true') {
    try {
      fs.unlinkSync(mergedPath)
      console.log(`   Removed temp: ${mergedPath}`)
    } catch {
      // ignore
    }
  } else if (mergedPath) {
    console.log(`   Kept merged input (DEBUG_MERGED_INPUT): ${mergedPath}`)
  }

  console.log('\n✅ Done.\n')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
