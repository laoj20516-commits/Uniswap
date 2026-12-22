/**
 * Read local token lists (same paths as `apps/web/src/constants/lists.ts`
 * `LOCAL_WEB_TOKEN_LIST_PATHS`), collect each token `logoURI`, and download into
 * `apps/web/public/web/{host}/…` using the same mirror layout as `webMirrorPath.ts` /
 * `uriToHttpUrls`.
 *
 * Lists scanned by default:
 *   - /web/tokens.coingecko.com/uniswap/all.json
 *   - /web/gateway.ipfs.io/ipns/tokens.uniswap.org/default.json
 *   - /web/raw.githubusercontent.com/.../ba-sec-list.json (tokens usually have no logoURI)
 *
 * Usage:
 *   yarn workspace @uniswap/interface sync:token-logos-from-token-lists
 *   node apps/web/scripts/sync-token-logos-from-token-lists.mjs --force --concurrency=12
 *   node apps/web/scripts/sync-token-logos-from-token-lists.mjs --chains=1,8453 --max=500
 *   node apps/web/scripts/sync-token-logos-from-token-lists.mjs --dry-run
 */
import fs from 'node:fs'
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'
import { downloadMirrorJob } from './utils/publicWebMirrorDownload.mjs'
import { mirrorJobFromLogoUri, shouldDownloadLogoUri } from './utils/webMirrorPath.mjs'

/** Mirrors `LOCAL_WEB_TOKEN_LIST_PATHS` in `apps/web/src/constants/lists.ts`. */
const DEFAULT_LIST_WEB_PATHS = [
  '/web/raw.githubusercontent.com/The-Blockchain-Association/sec-notice-list/master/ba-sec-list.json',
  '/web/tokens.coingecko.com/uniswap/all.json',
  '/web/gateway.ipfs.io/ipns/tokens.uniswap.org/default.json',
]

function parseArgs(argv) {
  let lists = DEFAULT_LIST_WEB_PATHS
  let force = false
  let dryRun = false
  let concurrency = 8
  let maxJobs = 0
  /** @type {Set<number> | null} */
  let chains = null

  for (const a of argv) {
    if (a === '--force') {
      force = true
    } else if (a === '--dry-run') {
      dryRun = true
    } else if (a.startsWith('--lists=')) {
      lists = a
        .slice('--lists='.length)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 8)
    } else if (a.startsWith('--max=')) {
      maxJobs = Math.max(0, parseInt(a.slice('--max='.length), 10) || 0)
    } else if (a.startsWith('--chains=')) {
      chains = new Set(
        a
          .slice('--chains='.length)
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n)),
      )
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: node apps/web/scripts/sync-token-logos-from-token-lists.mjs [options]

Options:
  --lists=/web/a.json,/web/b.json   Token list paths (default: LOCAL_WEB_TOKEN_LIST_PATHS)
  --chains=1,8453                   Only tokens on these chainIds
  --max=N                           Limit unique logo jobs (0 = all)
  --concurrency=N                   Parallel downloads (default: 8)
  --force                           Re-download existing mirror files
  --dry-run                         Print jobs only
`)
      process.exit(0)
    }
  }

  return { lists, force, dryRun, concurrency, maxJobs, chains }
}

/**
 * @param {unknown} listJson
 * @param {Set<number> | null} chains
 * @returns {string[]}
 */
function collectLogoUrisFromTokenList(listJson, chains) {
  /** @type {string[]} */
  const out = []
  if (!listJson || typeof listJson !== 'object') {
    return out
  }
  const root = /** @type {{ logoURI?: unknown, tokens?: unknown[] }} */ (listJson)
  if (typeof root.logoURI === 'string' && shouldDownloadLogoUri(root.logoURI)) {
    out.push(root.logoURI.trim())
  }
  if (!Array.isArray(root.tokens)) {
    return out
  }
  for (const t of root.tokens) {
    if (!t || typeof t !== 'object') {
      continue
    }
    const tok = /** @type {{ chainId?: unknown, logoURI?: unknown }} */ (t)
    if (chains) {
      const cid =
        typeof tok.chainId === 'number' ? tok.chainId : parseInt(String(tok.chainId ?? ''), 10)
      if (!Number.isFinite(cid) || !chains.has(cid)) {
        continue
      }
    }
    if (typeof tok.logoURI === 'string' && tok.logoURI.trim()) {
      const uri = tok.logoURI.trim()
      if (shouldDownloadLogoUri(uri)) {
        out.push(uri)
      }
    }
  }
  return out
}

/**
 * @typedef {{ rel: string, tryUrls: string[], meta?: { chainId?: number, addressLower?: string } }} LogoMirrorJob
 */

/**
 * @param {Map<string, LogoMirrorJob>} jobs
 * @param {string} logoUri
 * @param {{ chainId?: number, address?: string } | undefined} tokenMeta
 */
function addLogoUriJob(jobs, logoUri, tokenMeta) {
  const job = mirrorJobFromLogoUri(logoUri)
  if (!job) {
    return
  }
  const addressLower =
    typeof tokenMeta?.address === 'string' && /^0x[a-fA-F0-9]{40}$/.test(tokenMeta.address)
      ? tokenMeta.address.toLowerCase()
      : undefined
  const chainId =
    typeof tokenMeta?.chainId === 'number' && Number.isFinite(tokenMeta.chainId)
      ? tokenMeta.chainId
      : undefined
  const meta =
    addressLower !== undefined || chainId !== undefined ? { chainId, addressLower } : undefined

  const existing = jobs.get(job.rel)
  if (existing) {
    existing.tryUrls = [...new Set([...existing.tryUrls, ...job.tryUrls])]
    if (meta?.chainId !== undefined && existing.meta?.chainId === undefined) {
      existing.meta = { ...existing.meta, ...meta }
    }
    if (meta?.addressLower && !existing.meta?.addressLower) {
      existing.meta = { ...existing.meta, ...meta }
    }
    return
  }
  jobs.set(job.rel, { ...job, meta })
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
  const appsWeb = getAppsWebRoot()
  const outRoot = path.join(appsWeb, 'public', 'web')

  /** @type {Map<string, LogoMirrorJob>} */
  const jobs = new Map()
  const listSummaries = []

  for (const webPath of args.lists) {
    const rel = webPath.startsWith('/web/') ? webPath.slice('/web/'.length) : webPath.replace(/^\/+/, '')
    const abs = path.join(outRoot, rel)
    if (!fs.existsSync(abs)) {
      console.warn(`[warn] list missing: ${abs}`)
      continue
    }
    const json = JSON.parse(fs.readFileSync(abs, 'utf8'))
    const uris = collectLogoUrisFromTokenList(json, args.chains)
    let added = 0
    const tokens = Array.isArray(json.tokens) ? json.tokens : []
    if (typeof json.logoURI === 'string' && shouldDownloadLogoUri(json.logoURI)) {
      const beforeRoot = jobs.size
      addLogoUriJob(jobs, json.logoURI.trim())
      if (jobs.size > beforeRoot) {
        added += 1
      }
    }
    if (tokens.length > 0) {
      for (const t of tokens) {
        if (!t || typeof t !== 'object') {
          continue
        }
        const tok = /** @type {{ chainId?: unknown, address?: unknown, logoURI?: unknown }} */ (t)
        if (args.chains) {
          const cid =
            typeof tok.chainId === 'number' ? tok.chainId : parseInt(String(tok.chainId ?? ''), 10)
          if (!Number.isFinite(cid) || !args.chains.has(cid)) {
            continue
          }
        }
        if (typeof tok.logoURI !== 'string' || !tok.logoURI.trim()) {
          continue
        }
        const uri = tok.logoURI.trim()
        if (!shouldDownloadLogoUri(uri)) {
          continue
        }
        const before = jobs.size
        addLogoUriJob(jobs, uri, {
          chainId:
            typeof tok.chainId === 'number' ? tok.chainId : parseInt(String(tok.chainId ?? ''), 10),
          address: typeof tok.address === 'string' ? tok.address : undefined,
        })
        if (jobs.size > before) {
          added += 1
        }
      }
    } else {
      for (const uri of uris) {
        const before = jobs.size
        addLogoUriJob(jobs, uri)
        if (jobs.size > before) {
          added += 1
        }
      }
    }
    listSummaries.push({ webPath, tokens: Array.isArray(json.tokens) ? json.tokens.length : 0, logoUris: uris.length, newJobs: added })
  }

  let jobList = [...jobs.values()]
  if (args.maxJobs > 0 && jobList.length > args.maxJobs) {
    jobList = jobList.slice(0, args.maxJobs)
    console.log(`(Limited to first ${args.maxJobs} jobs via --max)\n`)
  }

  console.log(`Mirror root: ${outRoot}`)
  console.log('Lists:')
  for (const s of listSummaries) {
    console.log(`  ${s.webPath} — tokens=${s.tokens} logoURIs=${s.logoUris} unique-new=${s.newJobs}`)
  }
  console.log(`\nUnique mirror files to fetch: ${jobList.length}\n`)

  if (jobList.length === 0) {
    console.error('No downloadable logoURI jobs. Check lists or --chains filter.')
    process.exit(1)
  }

  if (args.dryRun) {
    for (const j of jobList.slice(0, 30)) {
      console.log(`  /web/${j.rel}`)
      console.log(`    ${j.tryUrls[0]}`)
    }
    if (jobList.length > 30) {
      console.log(`  … and ${jobList.length - 30} more`)
    }
    return
  }

  /** @type {{ status: string }[]} */
  const results = []
  let processed = 0

  await runPool(jobList, args.concurrency, async (job) => {
    const r = await downloadMirrorJob({
      outRoot,
      rel: job.rel,
      tryUrls: job.tryUrls,
      force: args.force,
      meta: job.meta,
    })
    results.push({ status: r.status })
    processed += 1
    if (r.status === 'written') {
      console.log(`[ok] ${job.rel}`)
    } else if (r.status === 'skipped') {
      if (processed % 500 === 0) {
        console.log(`… ${processed}/${jobList.length} (mostly skipped)`)
      }
    } else {
      console.warn(`[miss] ${job.rel} (${r.detail ?? r.status})`)
    }
  })

  const written = results.filter((x) => x.status === 'written').length
  const skipped = results.filter((x) => x.status === 'skipped').length
  const missingJobs = jobList.filter((_, i) => {
    const s = results[i]?.status
    return s === 'missing' || s === 'no-urls'
  })

  const manifestPath = path.join(outRoot, 'token-list-logo-sync-manifest.json')
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify(
      {
        syncedAt: new Date().toISOString(),
        lists: args.lists,
        chains: args.chains ? [...args.chains] : null,
        totals: { written, skipped, missing: missingJobs.length, jobs: jobList.length },
        missingPaths: missingJobs.map((j) => j.rel),
      },
      null,
      2,
    )}\n`,
  )

  console.log(
    `\nDone. written=${written} skipped=${skipped} missing=${missingJobs.length} (${jobList.length} unique paths).`,
  )
  console.log(`Manifest: ${manifestPath}`)
  console.log('Tip: restart `yarn dev` after large downloads; CoinGecko mirrors use local bypass when files exist.')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
