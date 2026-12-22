/**
 * Parse DevTools console logs (504/404 on `/web/...` token logos) and download missing files into
 * `apps/web/public/web/{mirror-path}` — the same paths the browser requests in dev.
 *
 * Also writes `token-logos/{chainId}_{address}.png` when the mirror path is Uniswap/assets ethereum.
 *
 * Usage:
 *   node apps/web/scripts/sync-token-logos-from-dev-log.mjs
 *   node apps/web/scripts/sync-token-logos-from-dev-log.mjs --log=path/to/console.log
 *   node apps/web/scripts/sync-token-logos-from-dev-log.mjs --force --concurrency=8
 *   node apps/web/scripts/sync-token-logos-from-dev-log.mjs --from-manifest
 *   type console.log | node apps/web/scripts/sync-token-logos-from-dev-log.mjs --stdin
 *
 * Default log: apps/web/scripts/fixtures/dev-console-logo-failures.sample.log
 * Manifest replay: public/web/dev-log-logo-sync-manifest.json (--from-manifest)
 *
 * After running, restart `yarn dev` so setupProxy serves new files from public/web (local bypass).
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { getAppsWebRoot, getRepoRootDir } from './utils/repoPaths.mjs'
import { loadUtilitiesFormatModule } from './utils/loadUtilitiesFormat.mjs'
import {
  collectMirrorJobsFromLogText,
  downloadMirrorJob,
  tryUrlsForMirrorRel,
} from './utils/publicWebMirrorDownload.mjs'

const { UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE } = loadUtilitiesFormatModule('webMirrorLogPatterns.ts')

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DEFAULT_LOG = path.join(__dirname, 'fixtures/dev-console-logo-failures.sample.log')
const TOKEN_LOGOS_OUT = 'token-logos'
const MANIFEST_FILENAME = 'dev-log-logo-sync-manifest.json'

/**
 * Resolve `--log` from repo root (`apps/web/scripts/...`) or from `apps/web` (`scripts/...`).
 */
export function resolveUserLogPath(logPath) {
  if (path.isAbsolute(logPath)) {
    return logPath
  }
  const normalized = logPath.replace(/\\/g, '/')
  const appsWeb = getAppsWebRoot()
  const repoRoot = getRepoRootDir()
  const candidates = [
    path.resolve(process.cwd(), logPath),
    path.join(repoRoot, normalized),
    path.join(appsWeb, normalized.replace(/^apps\/web\//, '')),
    path.join(appsWeb, normalized),
  ]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate
    }
  }
  if (normalized.startsWith('apps/web/')) {
    return path.join(repoRoot, normalized)
  }
  return path.resolve(process.cwd(), logPath)
}

function parseArgs(argv) {
  let logPath = DEFAULT_LOG
  let stdin = false
  let fromManifest = false
  let force = false
  let concurrency = 6
  let dryRun = false

  for (const a of argv) {
    if (a === '--stdin') {
      stdin = true
    } else if (a === '--from-manifest') {
      fromManifest = true
    } else if (a === '--force') {
      force = true
    } else if (a === '--dry-run') {
      dryRun = true
    } else if (a.startsWith('--log=')) {
      logPath = a.slice('--log='.length)
    } else if (a.startsWith('--concurrency=')) {
      concurrency = Math.max(1, parseInt(a.slice('--concurrency='.length), 10) || 6)
    } else if (a === '--help' || a === '-h') {
      console.log(`Usage: node apps/web/scripts/sync-token-logos-from-dev-log.mjs [options]

Options:
  --log=PATH       Console log file (repo: apps/web/scripts/... or from apps/web: scripts/...)
  --stdin          Read log text from stdin instead of --log
  --from-manifest  Download jobs from public/web/dev-log-logo-sync-manifest.json (no log required)
  --force          Re-download even when mirror file exists
  --concurrency=N  Parallel downloads (default: 6)
  --dry-run        List mirror paths only, no network
`)
      process.exit(0)
    }
  }

  return {
    logPath: resolveUserLogPath(logPath),
    stdin,
    fromManifest,
    force,
    concurrency,
    dryRun,
  }
}

/** @returns {Map<string, { rel: string, tryUrls: string[] }>} */
function loadJobsFromManifestFile(manifestPath) {
  /** @type {Map<string, { rel: string, tryUrls: string[] }>} */
  const jobs = new Map()
  if (!fs.existsSync(manifestPath)) {
    return jobs
  }
  const data = JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
  for (const entry of data.jobs ?? []) {
    const rel = String(entry.mirrorPath ?? '')
      .replace(/^\/web\//, '')
      .replace(/\\/g, '/')
    if (!rel || rel.split('/').some((s) => s === '..')) {
      continue
    }
    const fromManifest = Array.isArray(entry.tryUrls) ? entry.tryUrls.filter(Boolean) : []
    const tryUrls = [...new Set([...fromManifest, ...tryUrlsForMirrorRel(rel)])]
    jobs.set(rel, { rel, tryUrls })
  }
  return jobs
}

/** Official CloudFront assets mirrored under `public/web` (cross-network ETH mark). */
function loadOfficialCloudfrontBootstrapJobs() {
  /** @type {Map<string, { rel: string, tryUrls: string[] }>} */
  const jobs = new Map()
  const rel = 'didcmo2jyrnku.cloudfront.net/assets/eth.png'
  jobs.set(rel, {
    rel,
    tryUrls: [
      'https://didcmo2jyrnku.cloudfront.net/assets/eth.png',
      'https://token-icons.s3.amazonaws.com/eth.png',
    ],
  })
  return jobs
}

/** Merge `extra` into `jobs` by mirror rel (union tryUrls). */
function mergeJobMaps(jobs, extra) {
  for (const [rel, job] of extra) {
    const existing = jobs.get(rel)
    if (existing) {
      existing.tryUrls = [...new Set([...existing.tryUrls, ...job.tryUrls])]
    } else {
      jobs.set(rel, { rel: job.rel, tryUrls: [...job.tryUrls] })
    }
  }
}

async function readLogText({ logPath, stdin }) {
  if (stdin) {
    return await new Promise((resolve, reject) => {
      const chunks = []
      process.stdin.on('data', (c) => chunks.push(c))
      process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
      process.stdin.on('error', reject)
    })
  }
  if (!fs.existsSync(logPath)) {
    throw new Error(`Log file not found: ${logPath}`)
  }
  return fs.readFileSync(logPath, 'utf8')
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

function maybeCopyToTokenLogos(outRoot, rel, force) {
  const m = rel.match(UNISWAP_ASSETS_ETHEREUM_LOGO_MIRROR_REL_RE)
  if (!m) {
    return null
  }
  const addressLower = m[1].toLowerCase()
  const chainId = 1
  const src = path.join(outRoot, rel)
  const destDir = path.join(outRoot, TOKEN_LOGOS_OUT)
  const dest = path.join(destDir, `${chainId}_${addressLower}.png`)
  if (!fs.existsSync(src)) {
    return null
  }
  if (!force && fs.existsSync(dest)) {
    return { status: 'skipped', dest }
  }
  fs.mkdirSync(destDir, { recursive: true })
  fs.copyFileSync(src, dest)
  return { status: 'copied', dest }
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const appsWeb = getAppsWebRoot()
  const outRoot = path.join(appsWeb, 'public', 'web')
  const manifestPath = path.join(outRoot, MANIFEST_FILENAME)

  /** @type {Map<string, { rel: string, tryUrls: string[] }>} */
  let jobs
  let jobSourceLabel

  if (args.fromManifest) {
    jobs = loadJobsFromManifestFile(manifestPath)
    mergeJobMaps(jobs, loadOfficialCloudfrontBootstrapJobs())
    jobSourceLabel = 'manifest'
    if (jobs.size === 0) {
      console.error(`No jobs in manifest: ${manifestPath}`)
      process.exit(1)
    }
  } else {
    const logText = await readLogText(args)
    jobs = collectMirrorJobsFromLogText(logText)
    mergeJobMaps(jobs, loadJobsFromManifestFile(manifestPath))
    mergeJobMaps(jobs, loadOfficialCloudfrontBootstrapJobs())
    jobSourceLabel = 'log (+ manifest merge)'
    if (jobs.size === 0) {
      console.error(
        'No /web/ mirror logo paths found in log. Paste console lines with /web/raw.githubusercontent.com/ or /web/token-icons.s3.amazonaws.com/',
      )
      process.exit(1)
    }
  }

  const jobList = [...jobs.values()]

  console.log(`Mirror root: ${outRoot}`)
  console.log(`Jobs: ${jobList.length} unique path(s) from ${jobSourceLabel}\n`)

  if (args.dryRun) {
    for (const { rel, tryUrls } of jobList) {
      console.log(`  ${rel}`)
      console.log(`    try: ${tryUrls[0] ?? '(none)'}`)
    }
    return
  }

  /** @type {{ status: string, rel: string }[]} */
  const results = []

  await runPool(jobList, args.concurrency, async (job) => {
    const r = await downloadMirrorJob({
      outRoot,
      rel: job.rel,
      tryUrls: job.tryUrls,
      force: args.force,
    })
    results.push({ status: r.status, rel: job.rel })
    if (r.status === 'written') {
      console.log(`[ok] ${job.rel} <- ${r.from}`)
      maybeCopyToTokenLogos(outRoot, job.rel, args.force)
    } else if (r.status === 'skipped') {
      console.log(`[skip] ${job.rel} (exists)`)
    } else {
      console.warn(`[miss] ${job.rel} (${r.detail ?? r.status})`)
    }
  })

  const written = results.filter((x) => x.status === 'written').length
  const skipped = results.filter((x) => x.status === 'skipped').length
  const missing = results.filter((x) => x.status === 'missing' || x.status === 'no-urls').length

  const manifest = {
    syncedAt: new Date().toISOString(),
    log: args.fromManifest ? '(from-manifest)' : args.stdin ? '(stdin)' : args.logPath,
    jobs: jobList.map((j) => ({
      mirrorPath: `/web/${j.rel}`,
      diskPath: path.join('apps/web/public/web', j.rel),
      tryUrls: j.tryUrls,
    })),
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)

  console.log(
    `\nDone. written=${written} skipped=${skipped} missing=${missing} (upstream has no asset for missing tokens).`,
  )
  console.log(`Manifest: ${manifestPath}`)
  console.log('Tip: restart `yarn dev` if it was already running, then hard-refresh the page.')

  if (missing > 0 && written === 0 && skipped === 0) {
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
