/**
 * Generate chainified token list with bridgeInfo for L2 chains.
 *
 * Uses @laotl5342/token-list-bridge-utils to run chainify on an L1 token list,
 * enriching mainnet tokens with bridgeInfo (L1↔L2 address mappings).
 *
 * Input: env INPUT_URL or INPUT_PATH (or default: local default token list path).
 * Output: env OUTPUT_PATH or server/web/tokenlist.json（与 GET /api/lists/default 一致，前端有 BACKEND_BASE_URL 时即用此列表）
 *
 * Usage:
 *   默认合并镜像：`yarn build:tokenlist`（见 buildUnifiedChainifiedTokenlist.ts）
 *   仅本脚本（不合并）: `SKIP_MERGE_SOURCES=1 yarn build:tokenlist:legacy` 或 `tsx src/scripts/generateChainifiedTokenList.ts`
 *   INPUT_URL=... OUTPUT_PATH=... 可覆盖输入/输出
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { chainify } from '@laotl5342/token-list-bridge-utils'
import type { TokenInfo } from '@laotl5342/token-lists'
import { getBackendWebDir, resolveFirstExistingPath } from '../utils/runtimePaths.js'

const DEFAULT_OUTPUT_FILE = path.join(getBackendWebDir(), 'tokenlist.json')

function getDefaultTokenListPath(): string | null {
  const webDir = getBackendWebDir()
  const candidates = [
    path.join(process.cwd(), 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(webDir, 'uniswap-default.tokenlist.json'),
    path.join(process.cwd(), 'node_modules', '@laotl5342', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  return resolveFirstExistingPath(candidates)
}

/** Resolve chainify input: INPUT_PATH, INPUT_URL, default package list, or tokens.uniswap.org */
export function getChainifyInput(): string {
  const inputPath = process.env.INPUT_PATH
  if (inputPath && fs.existsSync(path.resolve(inputPath))) {
    return path.resolve(inputPath)
  }
  const inputUrl = process.env.INPUT_URL
  if (inputUrl && (inputUrl.startsWith('http://') || inputUrl.startsWith('https://'))) {
    return inputUrl
  }
  const defaultListPath = getDefaultTokenListPath()
  if (defaultListPath) {
    return defaultListPath
  }
  const defaultInputUrl = 'https://tokens.uniswap.org'
  console.log(`   Using default L1 list: ${defaultInputUrl}`)
  return defaultInputUrl
}

export function getChainifyOutputPath(): string {
  const out = process.env.OUTPUT_PATH
  return out ? path.resolve(out) : DEFAULT_OUTPUT_FILE
}

export async function chainifyToFile(
  input: string,
  outputFile: string
): Promise<{ tokenCount: number; withBridge: number }> {
  const chainifiedList = await chainify(input)
  const outputDir = path.dirname(outputFile)
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true })
  }
  fs.writeFileSync(outputFile, JSON.stringify(chainifiedList, null, 2), 'utf-8')
  const tokenCount = chainifiedList?.tokens?.length ?? 0
  const withBridge =
    chainifiedList?.tokens?.filter((t: TokenInfo) => t.extensions?.bridgeInfo)?.length ?? 0
  return { tokenCount, withBridge }
}

async function runLegacyCli(): Promise<void> {
  console.log('🚀 Generating chainified token list with bridgeInfo...\n')

  const input = getChainifyInput()
  const outputFile = getChainifyOutputPath()
  console.log(`   Input: ${input}`)

  try {
    const { tokenCount, withBridge } = await chainifyToFile(input, outputFile)
    console.log(`   Output: ${outputFile}`)
    console.log(`   Tokens: ${tokenCount}, with bridgeInfo: ${withBridge}`)
    console.log('\n✅ Done.\n')
  } catch (err) {
    console.error('❌ chainify failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  }
}

function isThisFileTheCliEntry(): boolean {
  const arg = process.argv[1]
  if (!arg) {return false}
  try {
    const self = path.resolve(fileURLToPath(import.meta.url))
    const run = path.resolve(arg)
    return self === run
  } catch {
    return false
  }
}

if (isThisFileTheCliEntry()) {
  void runLegacyCli()
}
