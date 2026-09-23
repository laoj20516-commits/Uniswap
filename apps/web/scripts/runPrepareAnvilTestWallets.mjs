/**
 * Spawn-safe entry: runs `prepare-anvil-wallets-cli.ts` with tsx (cwd = apps/web for path aliases).
 * Used by backend `bootstrapLocalRpcChain` when dynamic import of TS is undesirable.
 */
import { readFileSync, existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveAppsWebDir, resolveRepoRoot, resolveTsxCliEntry } from './resolveTsxForAppsWeb.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = resolveRepoRoot()
const appsWebDir = resolveAppsWebDir()
const tsxCli = resolveTsxCliEntry()
const cliScript = path.join(__dirname, 'prepare-anvil-wallets-cli.ts')
const registerModuleAliases = path.join(appsWebDir, 'playwright', 'register-module-aliases.cjs')

/** Preload Playwright monorepo aliases so tsx does not runtime-resolve permit2-sdk to dist/types/*.d.ts. */
function nodeOptionsWithModuleAliases(baseEnv) {
  const prior = baseEnv.NODE_OPTIONS?.trim()
  const requireAlias = `--require=${registerModuleAliases}`
  if (prior?.includes('register-module-aliases.cjs')) {
    return prior
  }
  return [prior, requireAlias].filter(Boolean).join(' ')
}

/** @param {string} filePath @returns {Record<string, string>} */
function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf-8')
  const out = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

/** `.env.defaults` → `.env` → `.env.local`（与 `run-anvil-fork.mjs` 一致；`process.env` 仍最高优先）。 */
function loadMergedRepoFileEnv(root) {
  return {
    ...parseDotEnvFile(path.join(root, '.env.defaults')),
    ...parseDotEnvFile(path.join(root, '.env')),
    ...parseDotEnvFile(path.join(root, '.env.local')),
  }
}

/**
 * @param {string} rpcHttpUrl
 * @param {{ amountEth?: string }} [options]
 */
export function runPrepareAnvilTestWallets(rpcHttpUrl, options = {}) {
  const fileEnv = loadMergedRepoFileEnv(repoRoot)
  const env = { ...fileEnv, ...process.env }
  if (options.amountEth?.trim()) {
    env.ANVIL_FUND_AMOUNT_ETH = options.amountEth.trim()
  }
  const result = spawnSync(
    process.execPath,
    [tsxCli, cliScript, rpcHttpUrl],
    {
      cwd: appsWebDir,
      env: {
        ...env,
        NODE_OPTIONS: nodeOptionsWithModuleAliases(env),
        TSX_TSCONFIG_PATH: path.join(appsWebDir, 'tsconfig.json'),
        UNISWAP_MONOREPO_ROOT: repoRoot,
      },
      stdio: 'inherit',
      shell: false,
    },
  )
  if (result.status !== 0) {
    throw new Error(
      `runPrepareAnvilTestWallets failed (exit ${result.status ?? 'unknown'}) for ${rpcHttpUrl}`,
    )
  }
}

const isDirectCliInvocation =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))

if (isDirectCliInvocation) {
  const rpcHttpUrl = process.argv[2]?.trim()
  if (!rpcHttpUrl) {
    console.error('Usage: node runPrepareAnvilTestWallets.mjs <rpcHttpUrl>')
    process.exit(1)
  }
  runPrepareAnvilTestWallets(rpcHttpUrl)
}
