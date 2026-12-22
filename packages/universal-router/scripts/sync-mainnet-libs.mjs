#!/usr/bin/env node
/**
 * Vendor lib/* at the same submodule commits as mainnet UniversalRouterV2 deploy (UR e1848a7a).
 * Required for verify:mainnet-bytecode — workspace packages/v4-periphery may be ahead of deploy.
 *
 * Env:
 *   UR_SYNC_OFFLINE=1 — skip git fetch; copy from monorepo fallbacks only (compile/build path).
 *
 * solmate: if `git fetch` fails (e.g. SSL_ERROR_SYSCALL on Windows), falls back to
 * `https://github.com/<owner>/<repo>/archive/<sha>.zip` (same tree as the pin).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import https from 'node:https'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const UR_ROOT = path.join(__dirname, '..')
const UR_LIB = path.join(UR_ROOT, 'lib')
const REPO_ROOT = path.join(UR_ROOT, '..', '..')
const OFFLINE = process.env.UR_SYNC_OFFLINE === '1'

/** Libs that must match deploy SHAs; never substitute packages/ workspace copies. */
const GIT_ONLY_LIBS = new Set(['v4-periphery', 'v2-core', 'v3-core', 'solmate'])

const SKIP_DIR_NAMES = new Set([
  'node_modules',
  'cache',
  'out',
  'foundry-out',
  '.git',
  '.turbo',
  'artifacts',
  '.forge-snapshots',
  'typechain',
  'dist',
  'coverage',
  '.vscode',
])

/** Submodule SHAs from Uniswap/universal-router @ e1848a7a33b0b80f92460dacdf9491434351fefe */
/** npm @uniswap/v2-core@1.0.1 / v3-core@1.0.0 gitHead (UR e1848a7a package.json). */
const LIB_PINS = [
  { dir: 'permit2', repo: 'https://github.com/Uniswap/permit2.git', sha: 'cc56ad0f3439c502c246fc5cfcc3db92bb8b7219' },
  { dir: 'solmate', repo: 'https://github.com/transmissions11/solmate.git', sha: '8d910d876f51c3b2585c9109409d601f600e68e1' },
  {
    dir: 'v2-core',
    repo: 'https://github.com/Uniswap/uniswap-v2-core.git',
    sha: '4dd59067c76dea4a0e8e4bfdda41877a6b16dedc',
  },
  {
    dir: 'v3-core',
    repo: 'https://github.com/Uniswap/uniswap-v3-core.git',
    sha: 'e3589b192d0be27e100cd0daaf6c97204fdb1899',
  },
  { dir: 'v3-periphery', repo: 'https://github.com/Uniswap/v3-periphery.git', sha: 'b325bb0905d922ae61fcc7df85ee802e8df5e96c' },
  { dir: 'v4-periphery', repo: 'https://github.com/Uniswap/v4-periphery.git', sha: '444c526b77d804590f0d7bc5a481af5a3277c952' },
  { dir: 'forge-std', repo: 'https://github.com/foundry-rs/forge-std.git', sha: '73d44ec7d124e3831bc5f832267889ffb6f9bc3f' },
]

/** Monorepo copies used when git fetch fails or UR_SYNC_OFFLINE=1. */
const LOCAL_FALLBACKS = {
  permit2: path.join(REPO_ROOT, 'packages', 'permit2'),
  // solmate: no LOCAL_FALLBACK — permit2/lib/solmate is a different commit and breaks bytecode verify
  'v3-periphery': path.join(REPO_ROOT, 'packages', 'v3-periphery'),
  // v4-periphery intentionally omitted — must come from git @444c526 for bytecode verify (not workspace).
  'forge-std': path.join(REPO_ROOT, 'packages', 'permit2', 'lib', 'forge-std'),
  'v4-periphery/lib/v4-core': path.join(REPO_ROOT, 'packages', 'v4-periphery', 'lib', 'v4-core'),
  'v4-periphery/lib/permit2': path.join(REPO_ROOT, 'packages', 'v4-periphery', 'lib', 'permit2'),
  'forge-std/lib/ds-test': path.join(REPO_ROOT, 'packages', 'permit2', 'lib', 'forge-std', 'lib', 'ds-test'),
  'v4-periphery/lib/v4-core/lib/forge-std': path.join(
    REPO_ROOT,
    'packages',
    'v4-periphery',
    'lib',
    'v4-core',
    'lib',
    'forge-std',
  ),
  'v4-periphery/lib/v4-core/lib/solmate': path.join(
    REPO_ROOT,
    'packages',
    'v4-periphery',
    'lib',
    'v4-core',
    'lib',
    'solmate',
  ),
  'v4-periphery/lib/v4-core/lib/forge-std/lib/ds-test': path.join(
    REPO_ROOT,
    'packages',
    'v4-periphery',
    'lib',
    'v4-core',
    'lib',
    'forge-std',
    'lib',
    'ds-test',
  ),
}

function shouldSkip(relPath) {
  if (!relPath) return false
  const parts = relPath.split(path.sep).filter(Boolean)
  return parts.some((p) => SKIP_DIR_NAMES.has(p))
}

function pinPath(target) {
  return path.join(target, '.ur-lib-pin')
}

function readPin(target) {
  const file = pinPath(target)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : null
}

function writePin(target, sha) {
  fs.writeFileSync(pinPath(target), `${sha}\n`, 'utf8')
}

function hasLibContent(target) {
  return (
    fs.existsSync(path.join(target, 'src')) ||
    fs.existsSync(path.join(target, 'contracts')) ||
    fs.existsSync(path.join(target, 'foundry.toml'))
  )
}

function run(cmd, args, cwd, { inherit = true } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: inherit ? 'inherit' : 'pipe',
    shell: process.platform === 'win32',
  })
  return r
}

function copyFromFallback({ dir, sha }) {
  const fallback = LOCAL_FALLBACKS[dir]
  if (!fallback || !fs.existsSync(fallback)) {
    throw new Error(`[sync-mainnet-libs] no local fallback for ${dir} (${fallback ?? 'unset'})`)
  }
  const target = path.join(UR_LIB, dir)
  fs.rmSync(target, { recursive: true, force: true })
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.cpSync(fallback, target, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(fallback, src)
      return !shouldSkip(rel)
    },
  })
  writePin(target, sha)
  console.warn(
    `[sync-mainnet-libs] ${dir} @ ${sha.slice(0, 12)} (local fallback: ${path.relative(REPO_ROOT, fallback)})`,
  )
}

function cloneAtShaFromGit({ dir, repo, sha }) {
  const target = path.join(UR_LIB, dir)
  fs.rmSync(target, { recursive: true, force: true })
  fs.mkdirSync(target, { recursive: true })
  const steps = [
    ['git', ['init']],
    ['git', ['remote', 'add', 'origin', repo]],
    ['git', ['fetch', '--depth', '1', 'origin', sha]],
    ['git', ['checkout', 'FETCH_HEAD']],
  ]
  for (const [cmd, args] of steps) {
    const r = run(cmd, args, target, { inherit: false })
    if (r.status !== 0) {
      const err = (r.stderr || Buffer.alloc(0)).toString('utf8').trim()
      throw new Error(`${cmd} ${args.join(' ')} failed in ${target}${err ? `: ${err}` : ''}`)
    }
  }
  writePin(target, sha)
  console.log(`[sync-mainnet-libs] ${dir} @ ${sha.slice(0, 12)}`)
}

function githubRepoSlug(repoUrl) {
  return repoUrl.replace(/^https:\/\/github\.com\//i, '').replace(/\.git\/?$/i, '')
}

function githubArchiveZipUrl(repo, sha) {
  return `https://github.com/${githubRepoSlug(repo)}/archive/${sha}.zip`
}

/** Follow GitHub redirects; write response body to dest. */
function downloadHttpsToFile(url, dest, redirectLeft = 8) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest)
    const req = https.get(url, { headers: { 'User-Agent': 'sync-mainnet-libs' } }, (res) => {
      if (
        redirectLeft > 0 &&
        res.statusCode &&
        [301, 302, 303, 307, 308].includes(res.statusCode) &&
        res.headers.location
      ) {
        file.close()
        fs.rmSync(dest, { force: true })
        const next = res.headers.location.startsWith('http')
          ? res.headers.location
          : new URL(res.headers.location, url).href
        downloadHttpsToFile(next, dest, redirectLeft - 1).then(resolve).catch(reject)
        return
      }
      if (res.statusCode !== 200) {
        file.close()
        fs.rmSync(dest, { force: true })
        reject(new Error(`HTTP ${res.statusCode} downloading ${url}`))
        return
      }
      res.pipe(file)
      file.on('finish', () => file.close(resolve))
      file.on('error', reject)
    })
    req.on('error', reject)
  })
}

function extractZipArchive(zipPath, destDir) {
  fs.mkdirSync(destDir, { recursive: true })
  const tar = run('tar', ['-xf', zipPath, '-C', destDir], UR_ROOT, { inherit: false })
  if (tar.status === 0) {
    return
  }
  if (process.platform === 'win32') {
    const psZip = zipPath.replace(/'/g, "''")
    const psDest = destDir.replace(/'/g, "''")
    const ps = run(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `Expand-Archive -LiteralPath '${psZip}' -DestinationPath '${psDest}' -Force`,
      ],
      UR_ROOT,
      { inherit: false },
    )
    if (ps.status === 0) {
      return
    }
    const err = (ps.stderr || Buffer.alloc(0)).toString('utf8').trim()
    throw new Error(`Expand-Archive failed${err ? `: ${err}` : ''}`)
  }
  const unzip = run('unzip', ['-q', zipPath, '-d', destDir], UR_ROOT, { inherit: false })
  if (unzip.status === 0) {
    return
  }
  const err = (tar.stderr || Buffer.alloc(0)).toString('utf8').trim()
  throw new Error(`tar/unzip failed to extract ${zipPath}${err ? `: ${err}` : ''}`)
}

function findSingleExtractedRoot(extractDir) {
  const dirs = fs.readdirSync(extractDir, { withFileTypes: true }).filter((e) => e.isDirectory())
  if (dirs.length !== 1) {
    throw new Error(`expected one top-level dir in ${extractDir}, got ${dirs.length}`)
  }
  return path.join(extractDir, dirs[0].name)
}

/** Official tree when git is blocked (SSL/proxy). Used for lib/solmate only. */
async function cloneAtShaFromGithubZip({ dir, repo, sha }) {
  const target = path.join(UR_LIB, dir)
  const zipUrl = githubArchiveZipUrl(repo, sha)
  const tmpRoot = path.join(os.tmpdir(), `ur-lib-sync-${process.pid}-${dir}`)
  const zipPath = path.join(tmpRoot, `${dir}-${sha}.zip`)
  const extractDir = path.join(tmpRoot, 'extract')

  fs.rmSync(tmpRoot, { recursive: true, force: true })
  fs.mkdirSync(tmpRoot, { recursive: true })

  try {
    await downloadHttpsToFile(zipUrl, zipPath)
    extractZipArchive(zipPath, extractDir)
    const extracted = findSingleExtractedRoot(extractDir)
    const marker = path.join(extracted, 'src', 'utils', 'SafeTransferLib.sol')
    if (!fs.existsSync(marker)) {
      throw new Error(`archive missing ${path.relative(extracted, marker)}`)
    }

    fs.rmSync(target, { recursive: true, force: true })
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.cpSync(extracted, target, { recursive: true })
    writePin(target, sha)
    console.warn(
      `[sync-mainnet-libs] ${dir} @ ${sha.slice(0, 12)} (github archive zip; git fetch unavailable)`,
    )
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true })
  }
}

async function syncLibAtSha(pin) {
  const target = path.join(UR_LIB, pin.dir)
  if (readPin(target) === pin.sha && hasLibContent(target)) {
    console.log(`[sync-mainnet-libs] ${pin.dir} @ ${pin.sha.slice(0, 12)} (skip; already pinned)`)
    return
  }

  if (OFFLINE) {
    if (GIT_ONLY_LIBS.has(pin.dir)) {
      throw new Error(
        `[sync-mainnet-libs] ${pin.dir} requires git fetch @ ${pin.sha} (set network or retry; no workspace fallback for bytecode).`,
      )
    }
    copyFromFallback(pin)
    return
  }

  try {
    cloneAtShaFromGit(pin)
  } catch (err) {
    if (pin.dir === 'solmate') {
      try {
        await cloneAtShaFromGithubZip(pin)
        return
      } catch (zipErr) {
        throw new Error(
          `[sync-mainnet-libs] solmate @ ${pin.sha} failed:\n` +
            `  git: ${err.message}\n` +
            `  github zip: ${zipErr.message}\n` +
            'Mainnet bytecode needs official solmate @ 8d910d87 (not permit2/lib/solmate).',
        )
      }
    }
    if (GIT_ONLY_LIBS.has(pin.dir)) {
      throw new Error(
        `[sync-mainnet-libs] git fetch failed for ${pin.dir} @ ${pin.sha}: ${err.message}\n` +
          'Mainnet bytecode verify needs the official tree. Retry sync:mainnet or fix network/proxy.',
      )
    }
    console.warn(`[sync-mainnet-libs] git fetch failed for ${pin.dir}: ${err.message}`)
    copyFromFallback(pin)
  }
}

function patchV3PeripheryOpenZeppelinImports(v3LibRoot) {
  const file = path.join(v3LibRoot, 'contracts', 'interfaces', 'INonfungiblePositionManager.sol')
  if (!fs.existsSync(file)) return
  let src = fs.readFileSync(file, 'utf8')
  src = src
    .replace(
      "import '@openzeppelin/contracts/token/ERC721/IERC721Metadata.sol';",
      "import '@openzeppelin/contracts/token/ERC721/extensions/IERC721Metadata.sol';",
    )
    .replace(
      "import '@openzeppelin/contracts/token/ERC721/IERC721Enumerable.sol';",
      "import '@openzeppelin/contracts/token/ERC721/extensions/IERC721Enumerable.sol';",
    )
  fs.writeFileSync(file, src, 'utf8')
  console.log('[sync-mainnet-libs] patched lib/v3-periphery for OZ5 ERC721 extensions paths')
}

/** Yarn workspace hoists Hardhat plugins to packages/universal-router/node_modules, not lib/v3-periphery/node_modules. */
function patchV3PeripheryTsconfig(v3LibRoot) {
  const file = path.join(v3LibRoot, 'tsconfig.json')
  if (!fs.existsSync(file)) return
  const tsconfig = {
    compilerOptions: {
      target: 'es2018',
      module: 'commonjs',
      strict: true,
      esModuleInterop: true,
      resolveJsonModule: true,
      outDir: 'dist',
      typeRoots: ['./typechain', '../../node_modules/@types', '../../node_modules/@nomiclabs'],
      types: ['hardhat-ethers', 'hardhat-waffle'],
    },
    include: ['./test'],
    files: ['./hardhat.config.ts'],
  }
  fs.writeFileSync(file, `${JSON.stringify(tsconfig, null, 2)}\n`, 'utf8')
  console.log('[sync-mainnet-libs] patched lib/v3-periphery/tsconfig.json for workspace Hardhat types')
}

/** Nested submodules under lib/v4-periphery @ 444c526 (UR e1848a7a). */
const V4_NESTED = [
  { dir: 'v4-periphery/lib/v4-core', repo: 'https://github.com/Uniswap/v4-core.git', sha: 'a7cf038cd568801a79a9b4cf92cd5b52c95c8585' },
  { dir: 'v4-periphery/lib/permit2', repo: 'https://github.com/Uniswap/permit2.git', sha: 'cc56ad0f3439c502c246fc5cfcc3db92bb8b7219' },
]

/** Deeper pins so `forge build` resolves ds-test / v4-core libs (not workspace packages/v4-periphery). */
const NESTED_EXTRA = [
  { dir: 'forge-std/lib/ds-test', repo: 'https://github.com/dapphub/ds-test.git', sha: 'e282159d5170298eb2455a6c05280ab5a73a4ef0' },
  {
    dir: 'v4-periphery/lib/v4-core/lib/forge-std',
    repo: 'https://github.com/foundry-rs/forge-std.git',
    sha: '1de6eecf821de7fe2c908cc48d3ab3dced20717f',
  },
  {
    dir: 'v4-periphery/lib/v4-core/lib/solmate',
    repo: 'https://github.com/transmissions11/solmate.git',
    sha: '4b47a19038b798b4a33d9749d25e570443520647',
  },
  {
    dir: 'v4-periphery/lib/v4-core/lib/forge-std/lib/ds-test',
    repo: 'https://github.com/dapphub/ds-test.git',
    sha: 'e282159d5170298eb2455a6c05280ab5a73a4ef0',
  },
]

/**
 * v4-core @ a7cf038 vendors openzeppelin as a git submodule; shallow clones leave an empty dir.
 * Copy from workspace only when IERC20 is missing (compile helper — not part of UR deploy bytecode).
 */
function ensureV4CoreOpenZeppelin() {
  const target = path.join(UR_LIB, 'v4-periphery', 'lib', 'v4-core', 'lib', 'openzeppelin-contracts')
  const marker = path.join(target, 'contracts', 'token', 'ERC20', 'IERC20.sol')
  if (fs.existsSync(marker)) {
    return
  }
  const fallback = path.join(REPO_ROOT, 'packages', 'v4-periphery', 'lib', 'v4-core', 'lib', 'openzeppelin-contracts')
  const fallbackMarker = path.join(fallback, 'contracts', 'token', 'ERC20', 'IERC20.sol')
  if (!fs.existsSync(fallbackMarker)) {
    throw new Error(
      '[sync-mainnet-libs] missing openzeppelin-contracts for v4-core (git submodule fetch failed and no workspace fallback).',
    )
  }
  fs.rmSync(target, { recursive: true, force: true })
  fs.cpSync(fallback, target, { recursive: true })
  console.warn(
    `[sync-mainnet-libs] v4-core/lib/openzeppelin-contracts (workspace fallback: ${path.relative(REPO_ROOT, fallback)})`,
  )
}

async function main() {
  for (const pin of LIB_PINS) {
    await syncLibAtSha(pin)
  }
  for (const pin of V4_NESTED) {
    await syncLibAtSha(pin)
  }
  for (const pin of NESTED_EXTRA) {
    await syncLibAtSha(pin)
  }
  ensureV4CoreOpenZeppelin()
  patchV3PeripheryOpenZeppelinImports(path.join(UR_LIB, 'v3-periphery'))
  patchV3PeripheryTsconfig(path.join(UR_LIB, 'v3-periphery'))
}

main().catch((e) => {
  console.error(e.message || e)
  process.exit(1)
})
