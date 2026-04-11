/**
 * Script to generate default token list (uniswap-default.tokenlist.json)
 *
 * Merges tokens from src/tokens/*.json, optionally runs chainify for bridgeInfo (RPC),
 * appends Solana, and writes to build/uniswap-default.tokenlist.json.
 *
 * Pattern aligned with server/src/scripts/generateLocalPoolsData.ts:
 * - Config from build.config.json (skipChainify, progressBar)
 * - Load config → build list → write output → log statistics
 *
 * Usage:
 *   yarn workspace @laotl5342/default-token-list build
 *   npx tsx src/buildTokenList.ts
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/** Load config only from packages/default-token-list/.env and packages/token-list-bridge-utils/.env for chainify RPC. */
function loadEnvForChainify(): void {
  const pkgDir = path.join(__dirname, '..')
  const defaultTokenListEnv = path.join(pkgDir, '.env')
  const bridgeUtilsEnv = path.join(pkgDir, '..', 'token-list-bridge-utils', '.env')

  function loadEnvFile(filePath: string): void {
    if (!fs.existsSync(filePath)) return
    const content = fs.readFileSync(filePath, 'utf-8')
    for (const line of content.split('\n')) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq <= 0) continue
      const key = trimmed.slice(0, eq).trim()
      let raw = trimmed.slice(eq + 1).trim()
      if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")))
        raw = raw.slice(1, -1).replace(/\\n/g, '\n')
      if (!process.env[key]) process.env[key] = raw
    }
  }

  loadEnvFile(defaultTokenListEnv)
  loadEnvFile(bridgeUtilsEnv)

  if (!process.env.MAINNET_RPC || process.env.MAINNET_RPC === '') {
    process.env.MAINNET_RPC =
      process.env.REACT_APP_MAINNET_RPC_URL ||
      process.env.REACT_APP_RPC_URL ||
      process.env.MAINNET_RPC_URL ||
      ''
  }
}
loadEnvForChainify()

// Try to import cli-progress, fallback to simple logging if not available (same as generateLocalPoolsData.ts)
let cliProgress: typeof import('cli-progress') | null = null
try {
  cliProgress = await import('cli-progress')
} catch {
  // cli-progress not installed, will use simple logging
}

const CONFIG_PATH = path.join(__dirname, '..', 'build.config.json')
const OUT_PATH = path.join(__dirname, '..', 'build', 'uniswap-default.tokenlist.json')

interface Config {
  skipChainify: boolean
  progressBar: boolean
}

const DEFAULT_CONFIG: Config = {
  skipChainify: false,
  progressBar: true,
}

function loadConfig(): Config {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const content = fs.readFileSync(CONFIG_PATH, 'utf-8')
      const fileConfig = JSON.parse(content) as Partial<Config>
      return { ...DEFAULT_CONFIG, ...fileConfig }
    }
  } catch (error) {
    console.warn(
      `Failed to load config from ${CONFIG_PATH}: ${error instanceof Error ? error.message : String(error)}, using defaults`
    )
  }
  return DEFAULT_CONFIG
}

async function buildDefaultTokenList(): Promise<void> {
  const config = loadConfig()
  if (config.skipChainify || process.env.SKIP_CHAINIFY === '1' || process.env.SKIP_CHAINIFY === 'true') {
    process.env.SKIP_CHAINIFY = '1'
  }

  console.error('Building default token list...')
  if (config.skipChainify) {
    console.error('skipChainify=true: offline build (no RPC).')
  } else {
    console.error('Running chainify (RPC calls, may take 2–5 min)...')
  }

  let progressBar: InstanceType<typeof import('cli-progress').SingleBar> | null = null
  if (config.progressBar && cliProgress && !process.env.SKIP_CHAINIFY) {
    progressBar = new cliProgress.SingleBar({
      format: 'chainify |{bar}| {percentage}%',
      barCompleteChar: '\u2588',
      barIncompleteChar: '\u2591',
      hideCursor: true,
    })
    progressBar.start(100, 0)
  }

  const buildList = (await import('./buildList.mjs')).default
  const listPromise = buildList()

  // Animate progress bar while chainify runs (update every 500ms, cap at 90% until done)
  let progressValue = 0
  const progressInterval =
    progressBar &&
    setInterval(() => {
      progressValue = Math.min(90, progressValue + 5)
      progressBar!.update(progressValue)
    }, 500)

  const list = await listPromise

  if (progressInterval) clearInterval(progressInterval)
  if (progressBar) {
    progressBar.update(100)
    progressBar.stop()
  }

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
  fs.writeFileSync(OUT_PATH, JSON.stringify(list, null, 2), 'utf8')

  const withBridgeInfo = list.tokens.filter(
    (t: { extensions?: { bridgeInfo?: unknown } }) => t.extensions?.bridgeInfo && Object.keys(t.extensions.bridgeInfo).length > 0
  ).length
  const byChain = list.tokens.reduce<Record<number, number>>((acc, t: { chainId: number }) => {
    acc[t.chainId] = (acc[t.chainId] ?? 0) + 1
    return acc
  }, {})

  console.error('\n=== Statistics ===')
  console.error(`Total tokens: ${list.tokens.length}`)
  console.error(`With bridgeInfo: ${withBridgeInfo}`)
  console.error('By chainId:', JSON.stringify(byChain, null, 2))
  console.error('==================\n')
  console.error('Build complete:', OUT_PATH)
}

if (
  import.meta.url === pathToFileURL(process.argv[1]!).href ||
  import.meta.url.endsWith(process.argv[1]!.replace(/\\/g, '/'))
) {
  buildDefaultTokenList()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err)
      process.exit(1)
    })
}

export { buildDefaultTokenList, loadConfig }
