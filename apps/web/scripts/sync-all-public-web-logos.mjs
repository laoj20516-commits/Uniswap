/**
 * One-shot logo sync for local dev: populate `apps/web/public/web/` mirrors used at runtime.
 *
 * Phases (in order):
 *   1. Optional backend ERC-20 address export (explore / rankings coverage)
 *   2. `token-logos/` + `token-icons.s3.amazonaws.com/` from backend + token lists
 *   3. CoinGecko list `logoURI` mirrors + missing `token-logos/{chainId}_{addr}.png`
 *   4. Propagate existing `token-logos/*.png` → GitHub Uniswap mirror paths (fixes raw.github 404)
 *   5. Wrapped native token logos
 *
 * Usage (from repo root):
 *   yarn workspace @uniswap/interface sync:all-public-web-logos
 *   yarn workspace @uniswap/interface sync:all-public-web-logos -- --skip-erc20-export
 *   yarn workspace @uniswap/interface sync:all-public-web-logos -- --force --concurrency=16
 *
 * @see packages/utilities/src/environment/uniswapMirrorLogoPaths.ts CHAIN_ID_TO_ASSET_REPO_NETWORK
 */
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { getAppsWebRoot, getRepoRootDir } from './utils/repoPaths.mjs'
import { loadUtilitiesSrcModule } from './utils/loadUtilitiesFormat.mjs'
import { propagateAllTokenLogosToMirrors } from './utils/propagateTokenLogoMirrors.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const { CHAIN_ID_TO_ASSET_REPO_NETWORK } = loadUtilitiesSrcModule('environment/uniswapMirrorLogoPaths.ts')

function parseArgs(argv) {
  let skipErc20Export = false
  let skipTokenlist = false
  let skipCoingecko = false
  let skipPropagate = false
  let skipWrappedNative = false
  let force = false
  let concurrency = 12
  /** @type {Set<number> | null} */
  let chains = null

  for (const a of argv) {
    if (a === '--skip-erc20-export') {
      skipErc20Export = true
    } else if (a === '--skip-tokenlist') {
      skipTokenlist = true
    } else if (a === '--skip-coingecko') {
      skipCoingecko = true
    } else if (a === '--skip-propagate') {
      skipPropagate = true
    } else if (a === '--skip-wrapped-native') {
      skipWrappedNative = true
    } else if (a === '--force') {
      force = true
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 12)
    } else if (a.startsWith('--chains=')) {
      chains = new Set(
        a
          .slice('--chains='.length)
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n)),
      )
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: node apps/web/scripts/sync-all-public-web-logos.mjs [options]

Options:
  --skip-erc20-export     Skip \`yarn workspace backend export:erc20-for-logo-sync\`
  --skip-tokenlist        Skip sync-token-logos-from-tokenlist.mjs
  --skip-coingecko        Skip CoinGecko --all-missing fallback
  --skip-propagate        Skip copying token-logos → github/s3 mirror paths
  --skip-wrapped-native   Skip download-wrapped-native-token-logos.mjs
  --force                 Re-download / overwrite existing files
  --concurrency=N         Parallel downloads (default: 12)
  --chains=1,137,...      Limit to chainIds (default: all in CHAIN_ID_TO_ASSET_REPO_NETWORK)
`)
      process.exit(0)
    }
  }

  return {
    skipErc20Export,
    skipTokenlist,
    skipCoingecko,
    skipPropagate,
    skipWrappedNative,
    force,
    concurrency,
    chains,
  }
}

function runNodeScript(scriptBasename, scriptArgs, { cwd }) {
  const scriptPath = path.join(__dirname, scriptBasename)
  console.log(`\n▶ ${path.basename(scriptPath)} ${scriptArgs.join(' ')}\n`)
  const r = spawnSync(process.execPath, [scriptPath, ...scriptArgs], {
    cwd,
    stdio: 'inherit',
    env: process.env,
  })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

function runYarn(cwd, ...args) {
  console.log(`\n▶ yarn ${args.join(' ')}\n`)
  const r = spawnSync('yarn', args, { cwd, stdio: 'inherit', shell: true, env: process.env })
  if (r.status !== 0) {
    process.exit(r.status ?? 1)
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const repoRoot = getRepoRootDir()
  const appsWeb = getAppsWebRoot()
  const outRoot = path.join(appsWeb, 'public', 'web')

  const supportedChainIds = Object.keys(CHAIN_ID_TO_ASSET_REPO_NETWORK)
    .map((k) => parseInt(k, 10))
    .filter((n) => Number.isFinite(n) && n !== 101)
    .sort((a, b) => a - b)

  console.log('=== sync-all-public-web-logos ===')
  console.log(`Output: ${outRoot}`)
  console.log(`Supported EVM chains (${supportedChainIds.length}): ${supportedChainIds.join(', ')}`)
  if (args.chains) {
    console.log(`Filter: ${[...args.chains].sort((a, b) => a - b).join(', ')}`)
  }

  const chainArg = args.chains ? [`--chains=${[...args.chains].join(',')}`] : []
  const forceArgs = args.force ? ['--force'] : []
  const concArg = [`--concurrency=${args.concurrency}`]

  if (!args.skipErc20Export) {
    runYarn(repoRoot, 'workspace', 'backend', 'export:erc20-for-logo-sync')
  }

  if (!args.skipTokenlist) {
    runNodeScript(
      'sync-token-logos-from-tokenlist.mjs',
      [
        ...forceArgs,
        '--scrub-placeholders',
        ...concArg,
        '--sources=tokenlist,unified,localTokens,stablecoins,localPools,forSupported,erc20Export',
        ...chainArg,
      ],
      { cwd: appsWeb },
    )
    runNodeScript(
      'sync-token-logos-from-token-lists.mjs',
      [...forceArgs, ...concArg, ...chainArg],
      { cwd: appsWeb },
    )
  }

  if (!args.skipCoingecko) {
    runNodeScript(
      'sync-token-logos-coingecko-fallback.mjs',
      ['--all-missing', ...forceArgs, ...concArg, ...chainArg],
      { cwd: appsWeb },
    )
  }

  if (!args.skipPropagate) {
    console.log('\n▶ propagate token-logos → GitHub + S3 mirror paths\n')
    const r = propagateAllTokenLogosToMirrors(outRoot, {
      force: args.force,
      chains: args.chains,
    })
    console.log(
      `Propagated ${r.files} token-logos file(s); wrote ${r.githubWritten} github mirror(s), ${r.s3Written} s3 mirror(s).\n`,
    )
  }

  if (!args.skipWrappedNative) {
    runNodeScript('download-wrapped-native-token-logos.mjs', forceArgs, { cwd: appsWeb })
  }

  console.log('\n=== Done ===')
  console.log('Restart `yarn dev` / `yarn web start`, then hard-refresh the browser (Ctrl+F5).')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
