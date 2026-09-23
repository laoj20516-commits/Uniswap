/**
 * Batch-download token logos:
 *
 * 1) **Legacy `token-logos/`** — `apps/web/public/web/token-logos/{chainId}_{addressLower}.png`
 *    from Uniswap/assets only (`logo.png`; EIP-55 path segment on GitHub). No synthetic WebP.
 *
 * 2) **S3 key mirror** — `apps/web/public/web/token-icons.s3.amazonaws.com/{addressLower}.png`
 *    from **`https://token-icons.s3.amazonaws.com/{addressLower}.png` only** (same pathname as
 *    production `buildTokenIconsS3AddressLogoUrl`). Browser-like `User-Agent` to reduce upstream 403.
 *
 * **Sources** (merge, dedupe by `chainId:address`):
 * - `tokenlist` — chainified list + `extensions.bridgeInfo` (same as `chainifiedTokenList.ts`)
 * - `unified` — `backend/src/web/unifiedDataSource.json`: `tokens`, `tokenlist.tokens`,
 *   `stablecoins.tokens`, `pools` (token0/token1 — same idea as GraphQL `topTokens` pool extraction)
 * - `localTokens` — `localTokens.json` array
 * - `stablecoins` — `stablecoins.json` array (standalone file; unified may already embed)
 * - `localPools` — `localPools.json` pools → token0/token1
 * - `forSupported` — `forSupportedTokens.json` (MoonPay-style supported list)
 * - `erc20Export` — `erc20AddressesForLogoSync.json` from backend (same rows as warmup
 *   `buildCommonTokensFromErc20Addresses`; generate with `yarn workspace backend export:erc20-for-logo-sync`)
 *
 * Uniswap/assets fetch (legacy PNG only): try `blockchains/{network}/assets/{checksummed}/logo.png`;
 * non-ethereum chains also try `blockchains/ethereum/...` on 404.
 *
 * Usage:
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --sources=unified,localPools
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --force --concurrency=12
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --force --scrub-placeholders
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --chains=1,8453
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --max=500
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --sources=erc20Export
 *   node apps/web/scripts/sync-token-logos-from-tokenlist.mjs --erc20-export=path/to/export.json
 *   yarn workspace @uniswap/interface sync:token-logos-production-refresh
 *
 * **Paths not covered here:** `{chainId}_native.png`, symbol keys (`eth.png`), `empty-token.webp` —
 * see `sync:wrapped-native-token-logos` / manual assets.
 *
 * Env: TOKENLIST_JSON_PATH overrides default tokenlist search when `tokenlist` is in `--sources`.
 *      ERC20_EXPORT_JSON_PATH overrides default `erc20AddressesForLogoSync.json` when `erc20Export` is in `--sources`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { getAddress } = require('ethers/lib/utils')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '../../..')
const BACKEND_WEB_DIR = path.join(REPO_ROOT, 'backend', 'src', 'web')
const OUT_DIR = path.join(__dirname, '../public/web/token-logos')
const TOKEN_ICONS_S3_OUT = path.join(__dirname, '../public/web/token-icons.s3.amazonaws.com')
const TOKEN_ICONS_S3_HTTPS_BASE = 'https://token-icons.s3.amazonaws.com'
const BASE =
  'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains'

/** Align with `download-wrapped-native-token-logos.mjs` — bare `fetch` often gets 403 from S3. */
const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

/** Default `--sources` when omitted or empty. */
const DEFAULT_SOURCES = [
  'tokenlist',
  'unified',
  'localTokens',
  'stablecoins',
  'localPools',
  'forSupported',
]

/**
 * chainId → Uniswap/assets folder. Keep in sync with
 * `packages/utilities/src/environment/uniswapMirrorLogoPaths.ts` / backend getLogoUrlForToken.
 */
const CHAIN_ID_TO_ASSET_REPO_NETWORK = {
  1: 'ethereum',
  137: 'polygon',
  42161: 'arbitrum',
  10: 'optimism',
  8453: 'base',
  56: 'smartchain',
  43114: 'avalanchec',
  42220: 'celo',
  81457: 'blast',
  7777777: 'zora',
  324: 'zksync',
  130: 'unichain',
  480: 'worldcoin',
  1868: 'soneium',
  5: 'ethereum',
  11155111: 'ethereum',
  421614: 'arbitrum',
  84532: 'base',
  196: 'ethereum',
  1301: 'ethereum',
  10143: 'monad',
}

/**
 * Pool / token row `chain` string → chainId (GraphQL `Chain` enum style in local JSON).
 */
const POOL_CHAIN_ENUM_TO_ID = {
  ETHEREUM: 1,
  POLYGON: 137,
  ARBITRUM: 42161,
  OPTIMISM: 10,
  BASE: 8453,
  BNB: 56,
  BLAST: 81457,
  AVALANCHE: 43114,
  CELO: 42220,
  WORLDCHAIN: 480,
  WORLD_CHAIN: 480,
  SONEIUM: 1868,
  ZORA: 7777777,
  ZKSYNC: 324,
  ZK_SYNC: 324,
  UNICHAIN: 130,
  ETHEREUM_SEPOLIA: 11155111,
  ETHEREUM_GOERLI: 5,
  X_LAYER: 196,
  ASTROCHAIN_SEPOLIA: 1301,
  MONAD_TESTNET: 10143,
  ARBITRUM_SEPOLIA: 421614,
  BASE_SEPOLIA: 84532,
}

const FOR_SUPPORTED_CHAIN_LABEL_TO_ID = {
  Ethereum: 1,
  Polygon: 137,
  'Arbitrum One': 42161,
  Optimism: 10,
  Base: 8453,
  'BNB Chain': 56,
  Celo: 42220,
  Avalanche: 43114,
}

const EVM_ADDR_RE = /^0x[a-fA-F0-9]{40}$/
const ZERO_ADDR = '0x0000000000000000000000000000000000000000'
/** No `Uniswap/assets` path for these placeholders; skip fetches. */
const NATIVE_PLACEHOLDER_EEE = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
const POLYGON_NATIVE_1010 = '0x0000000000000000000000000000000000001010'

/** Remove on-disk `chainId_0x…` files for addresses we never fetch (placeholders). */
const SCRUB_TOKEN_LOGO_ADDRESSES = new Set([ZERO_ADDR, NATIVE_PLACEHOLDER_EEE, POLYGON_NATIVE_1010])

function parseArgs(argv) {
  let tokenlist = process.env.TOKENLIST_JSON_PATH?.trim() || ''
  let erc20Export = process.env.ERC20_EXPORT_JSON_PATH?.trim() || ''
  let force = false
  let scrubPlaceholders = false
  let concurrency = 8
  let chains = null
  let maxJobs = 0
  /** @type {Set<string> | null} */
  let sources = null
  for (const a of argv) {
    if (a === '--force') {
      force = true
    } else if (a === '--scrub-placeholders') {
      scrubPlaceholders = true
    } else if (a.startsWith('--tokenlist=')) {
      tokenlist = a.slice('--tokenlist='.length)
    } else if (a.startsWith('--erc20-export=')) {
      erc20Export = a.slice('--erc20-export='.length)
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 8)
    } else if (a.startsWith('--chains=')) {
      chains = new Set(
        a
          .slice('--chains='.length)
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !Number.isNaN(n)),
      )
    } else if (a.startsWith('--max=')) {
      maxJobs = Math.max(0, parseInt(a.slice('--max='.length), 10) || 0)
    } else if (a.startsWith('--sources=')) {
      const raw = a.slice('--sources='.length).trim()
      sources = new Set(
        raw
          .split(',')
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean),
      )
    }
  }
  if (!sources || sources.size === 0) {
    // Must match `wants()` / `--sources=` parsing (lowercase keys).
    sources = new Set(DEFAULT_SOURCES.map((s) => s.toLowerCase()))
  }
  return { tokenlist, erc20Export, force, scrubPlaceholders, concurrency, chains, maxJobs, sources }
}

const TOKEN_LOGO_FILE_RE = /^(\d+)_(0x[a-fA-F0-9]{40})\.png$/

function scrubPlaceholderTokenLogos(outDir) {
  if (!fs.existsSync(outDir)) {
    return 0
  }
  let removed = 0
  for (const name of fs.readdirSync(outDir)) {
    const m = name.match(TOKEN_LOGO_FILE_RE)
    if (!m) {
      continue
    }
    const addrLower = m[2].toLowerCase()
    if (SCRUB_TOKEN_LOGO_ADDRESSES.has(addrLower)) {
      fs.unlinkSync(path.join(outDir, name))
      removed++
    }
  }
  return removed
}

function resolveTokenListPath(explicit) {
  if (explicit) {
    const p = path.isAbsolute(explicit) ? explicit : path.resolve(process.cwd(), explicit)
    return fs.existsSync(p) ? p : null
  }
  const candidates = [
    path.join(BACKEND_WEB_DIR, 'tokenlist.json'),
    path.join(REPO_ROOT, 'packages', 'token-list-bridge-utils', 'output', 'tokenlist-with-bridgeinfo.json'),
    path.join(REPO_ROOT, 'packages', 'token-list-bridge-utils', 'output', 'tokenlist.json'),
    path.join(REPO_ROOT, 'packages', 'default-token-list', 'build', 'uniswap-default.tokenlist.json'),
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c
    }
  }
  return null
}

function resolveUnifiedDataSourcePath() {
  const primary = path.join(BACKEND_WEB_DIR, 'unifiedDataSource.json')
  if (fs.existsSync(primary)) {
    return primary
  }
  const cwd = process.cwd()
  for (const p of [
    path.join(cwd, 'backend', 'src', 'web', 'unifiedDataSource.json'),
    path.join(cwd, 'src', 'web', 'unifiedDataSource.json'),
  ]) {
    if (fs.existsSync(p)) {
      return p
    }
  }
  return null
}

function resolveErc20ExportPath(explicit) {
  if (explicit) {
    const p = path.isAbsolute(explicit) ? explicit : path.resolve(process.cwd(), explicit)
    return fs.existsSync(p) ? p : null
  }
  const primary = path.join(BACKEND_WEB_DIR, 'erc20AddressesForLogoSync.json')
  if (fs.existsSync(primary)) {
    return primary
  }
  const cwd = process.cwd()
  for (const p of [
    path.join(cwd, 'backend', 'src', 'web', 'erc20AddressesForLogoSync.json'),
    path.join(cwd, 'src', 'web', 'erc20AddressesForLogoSync.json'),
  ]) {
    if (fs.existsSync(p)) {
      return p
    }
  }
  return null
}

function fileNameFor(chainId, addressLower, ext) {
  return `${chainId}_${addressLower}.${ext}`
}

function foldersToTry(chainId) {
  const primary = CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId]
  if (!primary) {
    return []
  }
  if (primary === 'ethereum') {
    return ['ethereum']
  }
  return [primary, 'ethereum']
}

function assetUrlsForLogoFile(chainId, addressLower, fileName) {
  const checksummed = getAddress(addressLower)
  const folders = foldersToTry(chainId)
  const urls = []
  for (const folder of folders) {
    urls.push(`${BASE}/${folder}/assets/${checksummed}/${fileName}`)
  }
  return urls
}

async function fetchFirstOk(urls) {
  for (const url of urls) {
    const res = await fetch(url, { redirect: 'follow', headers: FETCH_HEADERS })
    if (!res.ok) {
      continue
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length >= 32) {
      return { ok: true, buf, url }
    }
  }
  return { ok: false }
}

/** Exact production URL → same relative path under `public/web/token-icons.s3.amazonaws.com/`. */
function tokenIconsS3AddressPngUrl(addressLower) {
  return `${TOKEN_ICONS_S3_HTTPS_BASE}/${addressLower}.png`
}

async function fetchTokenIconsS3AddressPng(addressLower) {
  const url = tokenIconsS3AddressPngUrl(addressLower)
  const res = await fetch(url, { redirect: 'follow', headers: FETCH_HEADERS })
  if (!res.ok) {
    return { ok: false, url, status: res.status }
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 32) {
    return { ok: false, url, status: 'empty' }
  }
  return { ok: true, buf, url }
}

/**
 * @param {Set<number> | null} chainsFilter
 */
function createJobCollector(chainsFilter) {
  const keys = new Set()
  /** @type {{ chainId: number, address: string }[]} */
  const jobs = []
  function add(chainId, address) {
    if (!Number.isFinite(chainId) || chainId === 101) {
      return
    }
    if (!CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId]) {
      return
    }
    if (chainsFilter && !chainsFilter.has(chainId)) {
      return
    }
    const a = (address ?? '').trim()
    if (!EVM_ADDR_RE.test(a)) {
      return
    }
    const lower = a.toLowerCase()
    if (lower === ZERO_ADDR || lower === NATIVE_PLACEHOLDER_EEE || lower === POLYGON_NATIVE_1010) {
      return
    }
    const k = `${chainId}:${lower}`
    if (keys.has(k)) {
      return
    }
    keys.add(k)
    jobs.push({ chainId, address: lower })
  }
  return { add, jobs }
}

/**
 * @param {unknown[]} rows
 * @param {(c: number, a: string) => void} add
 */
function addFromTokenLikeRows(rows, add) {
  if (!Array.isArray(rows)) {
    return
  }
  for (const t of rows) {
    if (!t || typeof t !== 'object') {
      continue
    }
    const o = /** @type {{ chainId?: unknown, address?: unknown }} */ (t)
    const chainId =
      typeof o.chainId === 'number' ? o.chainId : parseInt(String(o.chainId ?? ''), 10)
    if (!Number.isFinite(chainId)) {
      continue
    }
    add(chainId, String(o.address ?? ''))
  }
}

function tokenAddressFromPoolSide(tok) {
  if (!tok || typeof tok !== 'object') {
    return null
  }
  const o = /** @type {{ id?: unknown, address?: unknown }} */ (tok)
  if (typeof o.address === 'string' && EVM_ADDR_RE.test(o.address)) {
    return o.address
  }
  const id = o.id
  if (typeof id === 'string') {
    if (id.includes(':')) {
      const tail = id.split(':').pop()
      if (tail && EVM_ADDR_RE.test(tail)) {
        return tail
      }
    }
    if (EVM_ADDR_RE.test(id)) {
      return id
    }
  }
  return null
}

function poolChainId(pool) {
  if (!pool || typeof pool !== 'object') {
    return null
  }
  const p = /** @type {{ chainId?: unknown, chain?: unknown }} */ (pool)
  if (typeof p.chainId === 'number' && p.chainId > 0) {
    return p.chainId
  }
  if (typeof p.chainId === 'string' && p.chainId.trim()) {
    const n = parseInt(p.chainId, 10)
    if (!Number.isNaN(n) && n > 0) {
      return n
    }
  }
  const ch = p.chain
  if (typeof ch === 'string') {
    const id = POOL_CHAIN_ENUM_TO_ID[ch]
    if (typeof id === 'number') {
      return id
    }
  }
  return null
}

/**
 * @param {unknown[]} pools
 * @param {(c: number, a: string) => void} add
 */
function addTokensFromPools(pools, add) {
  if (!Array.isArray(pools)) {
    return
  }
  for (const pool of pools) {
    const cid = poolChainId(pool)
    if (cid == null) {
      continue
    }
    for (const key of ['token0', 'token1']) {
      const side = /** @type {{ token0?: unknown, token1?: unknown }} */ (pool)[key]
      const addr = tokenAddressFromPoolSide(side)
      if (addr) {
        add(cid, addr)
      }
    }
  }
}

/**
 * @param {string} listPath
 * @param {(c: number, a: string) => void} add
 */
function collectFromTokenlistFile(listPath, add) {
  const raw = fs.readFileSync(listPath, 'utf8')
  const data = JSON.parse(raw)
  const tokens = Array.isArray(data.tokens) ? data.tokens : []
  for (const t of tokens) {
    const chainId = typeof t.chainId === 'number' ? t.chainId : parseInt(String(t.chainId ?? ''), 10)
    add(chainId, t.address)
    const bridge = t.extensions?.bridgeInfo
    if (bridge && typeof bridge === 'object') {
      for (const [destChainStr, info] of Object.entries(bridge)) {
        const destChainId = parseInt(destChainStr, 10)
        const bridged =
          info && typeof info === 'object' && typeof info.tokenAddress === 'string'
            ? info.tokenAddress
            : null
        if (bridged) {
          add(destChainId, bridged)
        }
      }
    }
  }
}

/**
 * @param {Record<string, unknown>} data
 * @param {(c: number, a: string) => void} add
 */
function collectFromUnifiedDocument(data, add) {
  addFromTokenLikeRows(/** @type {unknown[]} */ (data.tokens), add)
  const embeddedList = data.tokenlist
  if (embeddedList && typeof embeddedList === 'object' && Array.isArray(embeddedList.tokens)) {
    addFromTokenLikeRows(embeddedList.tokens, add)
  }
  const sc = data.stablecoins
  if (sc && typeof sc === 'object' && Array.isArray(sc.tokens)) {
    addFromTokenLikeRows(sc.tokens, add)
  }
  addTokensFromPools(/** @type {unknown[]} */ (data.pools), add)
}

/**
 * @param {string} filePath
 * @param {(c: number, a: string) => void} add
 */
function collectFromJsonTokenArrayFile(filePath, add) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const data = JSON.parse(raw)
  const rows = Array.isArray(data) ? data : []
  addFromTokenLikeRows(rows, add)
}

/**
 * @param {string} filePath
 * @param {(c: number, a: string) => void} add
 */
function collectFromLocalPoolsFile(filePath, add) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const data = JSON.parse(raw)
  const pools = Array.isArray(data) ? data : []
  addTokensFromPools(pools, add)
}

/**
 * @param {string} filePath
 * @param {(c: number, a: string) => void} add
 */
function collectFromErc20ExportFile(filePath, add) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const data = JSON.parse(raw)
  const tokens = Array.isArray(data.tokens) ? data.tokens : []
  addFromTokenLikeRows(tokens, add)
}

function collectFromForSupportedTokens(filePath, add) {
  const raw = fs.readFileSync(filePath, 'utf8')
  const rows = JSON.parse(raw)
  if (!Array.isArray(rows)) {
    return
  }
  for (const row of rows) {
    if (!row || typeof row !== 'object') {
      continue
    }
    const o = /** @type {{ chainId?: unknown, address?: unknown, cryptoCurrencyChain?: unknown }} */ (row)
    let chainId =
      typeof o.chainId === 'number' ? o.chainId : parseInt(String(o.chainId ?? ''), 10)
    if (!Number.isFinite(chainId) && typeof o.cryptoCurrencyChain === 'string') {
      const mapped = FOR_SUPPORTED_CHAIN_LABEL_TO_ID[o.cryptoCurrencyChain]
      if (typeof mapped === 'number') {
        chainId = mapped
      }
    }
    add(chainId, String(o.address ?? ''))
  }
}

async function runPool(items, concurrency, worker) {
  let next = 0
  const workers = Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, async () => {
    let idx
    while ((idx = next++) < items.length) {
      await worker(items[idx], idx)
    }
  })
  await Promise.all(workers)
}

function wants(sources, name) {
  return sources.has(name.toLowerCase())
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const { add, jobs: jobList } = createJobCollector(args.chains)
  const srcLines = []

  if (wants(args.sources, 'tokenlist')) {
    const listPath = resolveTokenListPath(args.tokenlist)
    if (listPath) {
      collectFromTokenlistFile(listPath, add)
      srcLines.push(`tokenlist: ${listPath}`)
    } else {
      process.stderr.write(
        '[warn] tokenlist: no file found (set TOKENLIST_JSON_PATH or --tokenlist=); skipped.\n',
      )
    }
  }

  if (wants(args.sources, 'unified')) {
    const uPath = resolveUnifiedDataSourcePath()
    if (uPath) {
      const data = JSON.parse(fs.readFileSync(uPath, 'utf8'))
      collectFromUnifiedDocument(data, add)
      srcLines.push(`unified: ${uPath} (tokens + embedded tokenlist/stablecoins + pools)`)
    } else {
      process.stderr.write('[warn] unified: unifiedDataSource.json not found; skipped.\n')
    }
  }

  if (wants(args.sources, 'localTokens')) {
    const p = path.join(BACKEND_WEB_DIR, 'localTokens.json')
    if (fs.existsSync(p)) {
      collectFromJsonTokenArrayFile(p, add)
      srcLines.push(`localTokens: ${p}`)
    } else {
      process.stderr.write('[warn] localTokens.json not found; skipped.\n')
    }
  }

  if (wants(args.sources, 'stablecoins')) {
    const p = path.join(BACKEND_WEB_DIR, 'stablecoins.json')
    if (fs.existsSync(p)) {
      collectFromJsonTokenArrayFile(p, add)
      srcLines.push(`stablecoins: ${p}`)
    } else {
      process.stderr.write('[warn] stablecoins.json not found; skipped.\n')
    }
  }

  if (wants(args.sources, 'localPools')) {
    const p = path.join(BACKEND_WEB_DIR, 'localPools.json')
    if (fs.existsSync(p)) {
      collectFromLocalPoolsFile(p, add)
      srcLines.push(`localPools: ${p}`)
    } else {
      process.stderr.write('[warn] localPools.json not found; skipped.\n')
    }
  }

  if (wants(args.sources, 'forSupported')) {
    const p = path.join(BACKEND_WEB_DIR, 'forSupportedTokens.json')
    if (fs.existsSync(p)) {
      collectFromForSupportedTokens(p, add)
      srcLines.push(`forSupported: ${p}`)
    } else {
      process.stderr.write('[warn] forSupportedTokens.json not found; skipped.\n')
    }
  }

  if (wants(args.sources, 'erc20export')) {
    const p = resolveErc20ExportPath(args.erc20Export)
    if (p) {
      collectFromErc20ExportFile(p, add)
      srcLines.push(`erc20Export: ${p} (warmup ERC20_ADDRESSES export)`)
    } else {
      process.stderr.write(
        '[warn] erc20Export: erc20AddressesForLogoSync.json not found (run `yarn workspace backend export:erc20-for-logo-sync` or set ERC20_EXPORT_JSON_PATH / --erc20-export=); skipped.\n',
      )
    }
  }

  let jobs = jobList
  if (jobs.length === 0) {
    console.error('No token jobs after merging sources. Check --sources and JSON paths under backend/src/web/.')
    process.exit(1)
  }

  if (args.maxJobs > 0 && jobs.length > args.maxJobs) {
    jobs = jobs.slice(0, args.maxJobs)
    process.stdout.write(`(Limited to first ${args.maxJobs} jobs via --max)\n`)
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  fs.mkdirSync(TOKEN_ICONS_S3_OUT, { recursive: true })

  if (args.scrubPlaceholders) {
    const n = scrubPlaceholderTokenLogos(OUT_DIR)
    if (n > 0) {
      process.stdout.write(
        `Scrubbed ${n} placeholder file(s) from token-logos (${[...SCRUB_TOKEN_LOGO_ADDRESSES].join(', ')}).\n`,
      )
    }
  }

  /** @type {{ legacy: 'written' | 'skipped' | 'missing' | 'error'; s3: 'written' | 'skipped' | 'missing' | 'error' }[]} */
  const rowResults = []

  process.stdout.write(`Sources:\n${srcLines.map((s) => `  - ${s}`).join('\n')}\n`)
  process.stdout.write(
    `Jobs: ${jobs.length} (deduped, Uniswap/assets-mapped EVM chains only)\nLegacy PNG: ${OUT_DIR}\nS3 mirror (exact pathname): ${TOKEN_ICONS_S3_OUT}\n\n`,
  )

  await runPool(jobs, args.concurrency, async (job) => {
    const { chainId, address } = job
    const pngPath = path.join(OUT_DIR, fileNameFor(chainId, address, 'png'))
    const s3Path = path.join(TOKEN_ICONS_S3_OUT, `${address}.png`)

    try {
      let legacy
      if (!args.force && fs.existsSync(pngPath)) {
        legacy = 'skipped'
      } else {
        const urls = assetUrlsForLogoFile(chainId, address, 'logo.png')
        const r = await fetchFirstOk(urls)
        if (!r.ok) {
          legacy = 'missing'
        } else {
          fs.writeFileSync(pngPath, r.buf)
          legacy = 'written'
        }
      }

      let s3
      if (!args.force && fs.existsSync(s3Path)) {
        s3 = 'skipped'
      } else {
        const s3r = await fetchTokenIconsS3AddressPng(address)
        if (s3r.ok) {
          fs.writeFileSync(s3Path, s3r.buf)
          s3 = 'written'
        } else {
          s3 = 'missing'
        }
      }

      rowResults.push({ legacy, s3 })
    } catch {
      rowResults.push({ legacy: 'error', s3: 'error' })
    }
  })

  const legW = rowResults.filter((x) => x.legacy === 'written').length
  const legS = rowResults.filter((x) => x.legacy === 'skipped').length
  const legM = rowResults.filter((x) => x.legacy === 'missing' || x.legacy === 'error').length
  const s3W = rowResults.filter((x) => x.s3 === 'written').length
  const s3S = rowResults.filter((x) => x.s3 === 'skipped').length
  const s3M = rowResults.filter((x) => x.s3 === 'missing' || x.s3 === 'error').length

  process.stdout.write(
    `\nDone. Legacy token-logos: ${legW} written, ${legS} skipped (existing), ${legM} missing/error.\n` +
      `token-icons.s3 mirror (${TOKEN_ICONS_S3_HTTPS_BASE}/<addr>.png only): ${s3W} written, ${s3S} skipped, ${s3M} missing/error (${rowResults.length} jobs).\n`,
  )
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
