/**
 * Download missing token logos into `apps/web/public/web/{host}/…` — **same relative path** the
 * browser requests as `/web/{host}/…` (zero offset). By default also copies each written mirror file
 * to `token-logos/{chainId}_{addr}.png` for `/web/token-logos/…` (disable with `--no-token-logos`).
 *
 * Sources per token: logoURI from lists → exact mirror rel; Uniswap/assets + token-icons S3 paths
 * the UI may request; DexScreener / GeckoTerminal only when they yield a resolvable mirror rel.
 *
 * Usage:
 *   node apps/web/scripts/sync-chain-missing-logos.mjs --chainId=42161
 *   node apps/web/scripts/sync-chain-missing-logos.mjs --log=scripts/fixtures/dev-console-logo-failures.sample.log
 *   node apps/web/scripts/sync-chain-missing-logos.mjs --chainId=42161 --force --concurrency=8
 *   node apps/web/scripts/sync-chain-missing-logos.mjs --chainId=42161 --no-token-logos
 */
import fs from 'node:fs'
import path from 'node:path'

import { getAppsWebRoot, getRepoRootDir } from './utils/repoPaths.mjs'
import { loadUtilitiesSrcModule } from './utils/loadUtilitiesFormat.mjs'

const {
  DEFAULT_NATIVE_CURRENCY_ADDRESS,
  ZERO_ADDRESS_NATIVE_SENTINEL,
  isNativeTokenAddressInput,
} = loadUtilitiesSrcModule('tokens/constants.ts')

const { getUniswapMirrorLogoWebPathCandidates } = loadUtilitiesSrcModule(
  'environment/uniswapMirrorLogoPaths.ts',
)

import {
  collectMirrorJobsFromLogText,
  downloadMirrorJob,
  tryUrlsForMirrorRel,
} from './utils/publicWebMirrorDownload.mjs'
import {
  mirrorJobFromLogoUri,
  resolveWebMirrorFilesystemRelativePath,
  isUnsafePublicWebMirrorRelativePath,
} from './utils/webMirrorPath.mjs'

const GECKO_NETWORK_BY_CHAIN_ID = {
  1: 'eth',
  42161: 'arbitrum',
  137: 'polygon_pos',
  10: 'optimism',
  8453: 'base',
  56: 'bsc',
  43114: 'avax',
}

const MIN_BYTES = 24
const ARBITRUM_ASSETS_DIR = path.join(
  getRepoRootDir(),
  'packages',
  'token-list-bridge-utils',
  'INPUT_URL',
  'github.com',
  'OffchainLabs',
  'arbitrum-token-lists',
  'src',
  'Assets',
)

function parseArgs(argv) {
  let chainId = null
  let max = Infinity
  let logPath = null
  let concurrency = 6
  let force = false
  let alsoTokenLogos = true

  for (const a of argv) {
    if (a.startsWith('--chainId=')) {
      chainId = parseInt(a.slice('--chainId='.length), 10)
    } else if (a.startsWith('--max=')) {
      max = parseInt(a.slice('--max='.length), 10) || Infinity
    } else if (a.startsWith('--log=')) {
      logPath = a.slice('--log='.length)
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 6)
    } else if (a === '--force') {
      force = true
    } else if (a === '--no-token-logos' || a === '--no-also-token-logos') {
      alsoTokenLogos = false
    } else if (a === '--also-token-logos') {
      alsoTokenLogos = true
    }
  }
  return { chainId, max, logPath, concurrency, force, alsoTokenLogos }
}

function isReadableMirrorFile(outRoot, rel) {
  try {
    const abs = path.join(outRoot, rel)
    return fs.existsSync(abs) && fs.statSync(abs).isFile() && fs.statSync(abs).size > MIN_BYTES
  } catch {
    return false
  }
}

/** @param {string} addressLower */
function shouldSkipLogoJobAddress(addressLower) {
  if (!/^0x[a-f0-9]{40}$/.test(addressLower)) {
    return true
  }
  if (isNativeTokenAddressInput(addressLower)) {
    return true
  }
  const lower = addressLower.toLowerCase()
  return (
    lower === ZERO_ADDRESS_NATIVE_SENTINEL.toLowerCase() ||
    lower === DEFAULT_NATIVE_CURRENCY_ADDRESS.toLowerCase()
  )
}

function ingestLogoUriRows(map, chainId, rows) {
  for (const row of rows) {
    const cid = row.chainId ?? row.chain_id
    if (cid !== chainId) {
      continue
    }
    const addr = String(row.address ?? '').toLowerCase()
    if (shouldSkipLogoJobAddress(addr)) {
      continue
    }
    const uri =
      row.logoURI ?? row.project?.logo?.url ?? row.project?.logoUrl ?? row.logo?.url
    if (typeof uri === 'string' && uri.trim()) {
      map.set(addr, uri.trim())
    }
  }
}

function ingestLogoUriJsonFile(map, chainId, filePath) {
  if (!fs.existsSync(filePath)) {
    return
  }
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'))
  if (Array.isArray(data)) {
    ingestLogoUriRows(map, chainId, data)
    return
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const [addr, uri] of Object.entries(data)) {
      const lower = String(addr).toLowerCase()
      if (shouldSkipLogoJobAddress(lower)) {
        continue
      }
      if (typeof uri === 'string' && uri.trim()) {
        map.set(lower, uri.trim())
      }
    }
    ingestLogoUriRows(map, chainId, data.tokens ?? [])
  }
}

function loadLogoUriMap(chainId) {
  const root = getRepoRootDir()
  /** @type {Map<string, string>} */
  const map = new Map()

  const jsonSources = [
    path.join(root, 'backend', 'src', 'web', 'unifiedDataSource.json'),
    path.join(root, 'backend', 'src', 'web', 'tokenlist.json'),
    path.join(root, 'backend', 'src', 'web', 'logo_uris.json'),
    path.join(root, 'backend', 'src', 'web', 'coingecko_uris.json'),
    path.join(ARBITRUM_ASSETS_DIR, 'logo_uris.json'),
    path.join(ARBITRUM_ASSETS_DIR, 'coingecko_uris.json'),
    path.join(ARBITRUM_ASSETS_DIR, '42161_arbitrum_native_token_list.json'),
  ]

  for (const file of jsonSources) {
    if (file.endsWith('logo_uris.json') || file.endsWith('coingecko_uris.json')) {
      ingestLogoUriJsonFile(map, chainId, file)
      continue
    }
    if (!fs.existsSync(file)) {
      continue
    }
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    ingestLogoUriRows(map, chainId, [
      ...(data.tokens ?? []),
      ...(data.tokenlist?.tokens ?? []),
      ...(data.stablecoins?.tokens ?? []),
    ])
  }
  return map
}

/**
 * @param {Map<string, { rel: string, tryUrls: string[] }>} jobs
 * @param {string} rel
 * @param {string[]} tryUrls
 */
function mergeMirrorJob(jobs, rel, tryUrls) {
  if (!rel || isUnsafePublicWebMirrorRelativePath(rel)) {
    return
  }
  const normalized = rel.replace(/\\/g, '/')
  const extra = [...new Set([...(tryUrls ?? []), ...tryUrlsForMirrorRel(normalized)])].filter(Boolean)
  const existing = jobs.get(normalized)
  if (existing) {
    existing.tryUrls = [...new Set([...existing.tryUrls, ...extra])]
    return
  }
  jobs.set(normalized, { rel: normalized, tryUrls: extra })
}

/** Mirror rel(s) for one logo URI (exact host/path under public/web). */
function addJobsFromLogoUri(jobs, logoUri) {
  const trimmed = String(logoUri ?? '').trim()
  if (!trimmed) {
    return
  }
  const fromHelper = mirrorJobFromLogoUri(trimmed)
  if (fromHelper) {
    mergeMirrorJob(jobs, fromHelper.rel, fromHelper.tryUrls)
    return
  }
  const rel = resolveWebMirrorFilesystemRelativePath(trimmed)
  if (!rel) {
    return
  }
  const tryUrls = []
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    tryUrls.push(trimmed)
  } else if (trimmed.startsWith('ipfs://')) {
    tryUrls.push(`https://ipfs.io/ipfs/${trimmed.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')}`)
  }
  tryUrls.push(`https://${rel}`)
  mergeMirrorJob(jobs, rel, tryUrls)
}

/**
 * @param {Map<string, { rel: string, tryUrls: string[] }>} jobs
 * @param {number} chainId
 * @param {string} addressLower
 * @param {string | undefined} logoUri
 */
function collectMirrorJobsForToken(jobs, chainId, addressLower, logoUri) {
  if (logoUri) {
    addJobsFromLogoUri(jobs, logoUri)
  }
  for (const webPath of getUniswapMirrorLogoWebPathCandidates(chainId, addressLower)) {
    const rel = resolveWebMirrorFilesystemRelativePath(webPath)
    if (rel) {
      mergeMirrorJob(jobs, rel, tryUrlsForMirrorRel(rel))
    }
  }
  mergeMirrorJob(
    jobs,
    `token-icons.s3.amazonaws.com/${addressLower}.png`,
    tryUrlsForMirrorRel(`token-icons.s3.amazonaws.com/${addressLower}.png`),
  )
}

async function dexScreenerImage(address) {
  try {
    const res = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return null
    }
    const data = await res.json()
    const url = data?.pairs?.[0]?.info?.imageUrl
    return typeof url === 'string' && url.trim() ? url.trim() : null
  } catch {
    return null
  }
}

async function geckoTerminalImage(chainId, address) {
  const network = GECKO_NETWORK_BY_CHAIN_ID[chainId]
  if (!network) {
    return null
  }
  try {
    const res = await fetch(`https://api.geckoterminal.com/api/v2/networks/${network}/tokens/${address}`, {
      headers: { Accept: 'application/json' },
    })
    if (!res.ok) {
      return null
    }
    const data = await res.json()
    const url = data?.data?.attributes?.image_url
    return typeof url === 'string' && url.trim() ? url.trim() : null
  } catch {
    return null
  }
}

async function runPool(items, concurrency, worker) {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, items.length)) }, async () => {
      let idx
      while ((idx = next++) < items.length) {
        await worker(items[idx], idx)
      }
    }),
  )
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const outRoot = path.join(getAppsWebRoot(), 'public', 'web')

  /** @type {Map<string, { rel: string, tryUrls: string[] }>} */
  const jobs = new Map()

  if (args.logPath) {
    const logAbs = path.isAbsolute(args.logPath)
      ? args.logPath
      : path.join(getAppsWebRoot(), args.logPath.replace(/^apps\/web\//, ''))
    const text = fs.readFileSync(logAbs, 'utf8')
    const fromLog = collectMirrorJobsFromLogText(text)
    for (const job of fromLog.values()) {
      if (job?.rel) {
        mergeMirrorJob(jobs, job.rel, job.tryUrls)
      }
    }
  } else if (Number.isFinite(args.chainId)) {
    const logoUris = loadLogoUriMap(args.chainId)
    const addresses = [...logoUris.keys()]
    for (const addr of addresses) {
      collectMirrorJobsForToken(jobs, args.chainId, addr, logoUris.get(addr))
    }
    const probeApis = addresses.filter((addr) => !logoUris.get(addr))
    await runPool(probeApis, Math.min(4, args.concurrency), async (addr) => {
      const ds = await dexScreenerImage(addr)
      if (ds) {
        addJobsFromLogoUri(jobs, ds)
      }
      const gt = await geckoTerminalImage(args.chainId, addr)
      if (gt) {
        addJobsFromLogoUri(jobs, gt)
      }
    })
  } else {
    console.error('Specify --chainId=42161 or --log=path/to/console.log')
    process.exit(1)
  }

  /** @type {{ rel: string, tryUrls: string[] }[]} */
  let jobList = [...jobs.values()]
  if (!args.force) {
    jobList = jobList.filter((j) => !isReadableMirrorFile(outRoot, j.rel))
  }
  if (Number.isFinite(args.max)) {
    jobList = jobList.slice(0, args.max)
  }

  console.log(`Mirror root: ${outRoot}`)
  console.log(
    `Jobs: ${jobList.length} missing mirror path(s) (exact /web/ layout${
      args.alsoTokenLogos ? '; also token-logos/{chainId}_{addr}.png' : ''
    })\n`,
  )

  let ok = 0
  let miss = 0

  await runPool(jobList, args.concurrency, async (job) => {
    const r = await downloadMirrorJob({
      outRoot,
      rel: job.rel,
      tryUrls: job.tryUrls,
      force: args.force,
      skipTokenLogosAlias: !args.alsoTokenLogos,
    })
    if (r.status === 'written' || r.status === 'skipped') {
      ok++
      console.log(`[${r.status}] ${r.rel}${r.from ? ` <- ${r.from}` : ''}`)
      if (r.tokenLogosRel) {
        console.log(`  (alias) ${r.tokenLogosRel}`)
      }
    } else {
      miss++
      console.warn(`[miss] ${job.rel}`)
    }
  })

  console.log(`\nDone. ok/skipped=${ok} miss=${miss}`)
  console.log('Disk layout: apps/web/public/web/{rel}  ↔  browser GET /web/{rel}')
  process.exit(miss > 0 ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
