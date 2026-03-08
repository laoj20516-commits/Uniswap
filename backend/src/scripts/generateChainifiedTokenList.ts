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
 *   yarn build:tokenlist  或 yarn generate:chainified-token-list
 *   INPUT_URL=... OUTPUT_PATH=... 可覆盖输入/输出
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { chainify } from '@laotl5342/token-list-bridge-utils'
import type { TokenInfo } from '@laotl5342/token-lists'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const DEFAULT_OUTPUT_FILE = path.resolve(__dirname, '../web/tokenlist.json')

function getDefaultTokenListPath(): string | null {
  const cwd = process.cwd()
  const candidates = [
    path.join(cwd, 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(cwd, '..', 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
    path.join(__dirname, '..', 'web', 'uniswap-default.tokenlist.json'),
    path.join(cwd, 'node_modules', '@laotl5342', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  for (const p of candidates) {
    const resolved = path.resolve(p)
    if (fs.existsSync(resolved)) {
      return resolved
    }
  }
  return null
}

function getInput(): string {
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
  // 未设置 INPUT_URL/INPUT_PATH 且本地无 default-token-list 时，使用默认 L1 列表 URL
  const defaultInputUrl = 'https://tokens.uniswap.org'
  console.log(`   Using default L1 list: ${defaultInputUrl}`)
  return defaultInputUrl
}

function getOutputPath(): string {
  const out = process.env.OUTPUT_PATH
  return out ? path.resolve(out) : DEFAULT_OUTPUT_FILE
}

async function main(): Promise<void> {
  console.log('🚀 Generating chainified token list with bridgeInfo...\n')

  const input = getInput()
  const outputFile = getOutputPath()
  console.log(`   Input: ${input}`)

  try {
    const chainifiedList = await chainify(input)
    const outputDir = path.dirname(outputFile)
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true })
    }
    fs.writeFileSync(outputFile, JSON.stringify(chainifiedList, null, 2), 'utf-8')
    console.log(`   Output: ${outputFile}`)
    const tokenCount = chainifiedList?.tokens?.length ?? 0
    const withBridgeInfo =
      chainifiedList?.tokens?.filter((t: TokenInfo) => t.extensions?.bridgeInfo)?.length ?? 0
    console.log(`   Tokens: ${tokenCount}, with bridgeInfo: ${withBridgeInfo}`)
    console.log('\n✅ Done.\n')
  } catch (err) {
    console.error('❌ chainify failed:', err instanceof Error ? err.message : err)
    process.exit(1)
  }
}

main()
