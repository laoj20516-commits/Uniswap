/**
 * npm run phase03:acquire — download official archives / std docs / SDK metadata.
 * No placeholder trees. BLOCKED when size/disk/env prevents real acquisition.
 */
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ROOT,
  EVIDENCE,
  ARCHIVES,
  LICENSES,
  STANDARDS,
  SDK_META,
  CACHE,
  ensureDirs,
  log,
  downloadToFile,
  resolveGithubRef,
  downloadGithubLicense,
  fetchJson,
  sha256File,
  freeDiskBytes,
} from './helpers.mjs'
import { ACQUIRE_PLANS, DEFAULT_MAX_ARCHIVE_BYTES } from './catalog.mjs'

ensureDirs()
log({ event: 'ACQUIRE_START' })

const envReportPath = join(EVIDENCE, 'ENVIRONMENT-REPORT.json')
if (!existsSync(envReportPath)) {
  console.error('Run npm run phase03:preflight first')
  process.exit(1)
}

function archiveUrl(owner, repo, { tag, commit }) {
  if (tag) return `https://codeload.github.com/${owner}/${repo}/tar.gz/refs/tags/${encodeURIComponent(tag)}`
  if (commit) return `https://codeload.github.com/${owner}/${repo}/tar.gz/${commit}`
  return null
}

async function acquireGithub(plan) {
  const { owner, repo, tag, commit } = plan.github
  const maxBytes = plan.maxArchiveBytes || DEFAULT_MAX_ARCHIVE_BYTES
  const resolved = await resolveGithubRef(owner, repo, { tag, commit })
  log({ event: 'RESOLVE_REF', id: plan.id, ...resolved })

  const tryOrder = []
  if (plan.mode === 'GITHUB_COMMIT_ARCHIVE' && (resolved.commit || commit)) {
    tryOrder.push({ kind: 'commit', ref: resolved.commit || commit })
    if (tag) tryOrder.push({ kind: 'tag', ref: tag })
  } else {
    if (tag) tryOrder.push({ kind: 'tag', ref: tag })
    if (resolved.commit || commit) tryOrder.push({ kind: 'commit', ref: resolved.commit || commit })
  }

  const dir = join(ARCHIVES, plan.id)
  mkdirSync(dir, { recursive: true })

  let lastErr = null
  for (const attempt of tryOrder) {
    const url =
      attempt.kind === 'tag'
        ? archiveUrl(owner, repo, { tag: attempt.ref })
        : archiveUrl(owner, repo, { commit: attempt.ref })
    const dest = join(dir, `${plan.id}-${attempt.kind}-${String(attempt.ref).replace(/[^\w.-]+/g, '_')}.tar.gz`)
    log({ event: 'DOWNLOAD_TRY', id: plan.id, url, maxBytes })
    const dl = await downloadToFile(url, dest, { maxBytes })
    if (dl.ok) {
      const licDest = join(LICENSES, `${plan.id}-LICENSE.txt`)
      const lic = await downloadGithubLicense(owner, repo, licDest)
      // lockfile best-effort: note presence after we don't extract; record null unless npm lock in sibling
      return {
        acquisitionStatus: 'ACQUIRED',
        releaseVersion: tag || null,
        tag: tag || null,
        commit: resolved.commit || (attempt.kind === 'commit' ? attempt.ref : null),
        archivePath: `upstream/source-archives/${plan.id}/${dest.split(/[/\\]/).pop()}`,
        archiveAbs: dest,
        sha256: dl.sha256,
        bytes: dl.bytes,
        licensePath: lic.ok ? `upstream/licenses/${plan.id}-LICENSE.txt` : null,
        licenseSpdx: lic.spdx || null,
        licenseSha256: lic.sha256 || null,
        downloadUrl: url,
        mode: plan.mode,
      }
    }
    lastErr = dl
    log({ event: 'DOWNLOAD_FAIL', id: plan.id, error: dl.error, status: dl.status, bytes: dl.bytes })
    if (existsSync(dest)) {
      try {
        writeFileSync(dest + '.failed', JSON.stringify(dl))
      } catch {
        /* ignore */
      }
    }
  }

  // Still capture official LICENSE via API when archive blocked (not a source placeholder).
  const licDest = join(LICENSES, `${plan.id}-LICENSE.txt`)
  const lic = await downloadGithubLicense(owner, repo, licDest)
  return {
    acquisitionStatus: 'BLOCKED',
    releaseVersion: tag || null,
    tag: tag || null,
    commit: resolved.commit || commit || null,
    archivePath: null,
    sha256: null,
    licensePath: lic.ok ? `upstream/licenses/${plan.id}-LICENSE.txt` : null,
    licenseSpdx: lic.spdx || null,
    licenseSha256: lic.sha256 || null,
    blockReason: lastErr?.error || 'DOWNLOAD_FAILED',
    blockDetail: lastErr,
    mode: plan.mode,
  }
}

async function acquirePypi(plan) {
  const name = plan.pypi.name
  const want = plan.pypi.version
  const meta = await fetchJson(`https://pypi.org/pypi/${encodeURIComponent(name)}/${want}/json`)
  if (!meta.ok || !meta.json?.urls) {
    return {
      acquisitionStatus: 'BLOCKED',
      releaseVersion: want,
      blockReason: `PYPI_META_${meta.status}`,
      mode: plan.mode,
    }
  }
  const sdist = meta.json.urls.find((u) => u.packagetype === 'sdist')
  if (!sdist) {
    return {
      acquisitionStatus: 'BLOCKED',
      releaseVersion: want,
      blockReason: 'NO_SDIST',
      mode: plan.mode,
    }
  }
  const dir = join(ARCHIVES, plan.id)
  mkdirSync(dir, { recursive: true })
  const filename = sdist.filename
  const dest = join(dir, filename)
  const maxBytes = plan.maxArchiveBytes || DEFAULT_MAX_ARCHIVE_BYTES
  const dl = await downloadToFile(sdist.url, dest, { maxBytes })
  if (!dl.ok) {
    return {
      acquisitionStatus: 'BLOCKED',
      releaseVersion: want,
      blockReason: dl.error,
      blockDetail: dl,
      mode: plan.mode,
    }
  }
  // license from GitHub if known — else leave null (license text may be inside sdist)
  let licensePath = null
  let licenseSha256 = null
  if (sdist.url.includes('files.pythonhosted.org')) {
    // extract license via tar if possible is heavy; record PyPI Yanked/metadata license
  }
  const licMeta = meta.json.info?.license || meta.json.info?.license_expression || null
  return {
    acquisitionStatus: 'ACQUIRED',
    releaseVersion: want,
    tag: null,
    commit: null,
    archivePath: `upstream/source-archives/${plan.id}/${filename}`,
    sha256: dl.sha256,
    bytes: dl.bytes,
    pypiSha256: sdist.digests?.sha256 || null,
    integrityMatchPypi: sdist.digests?.sha256 ? sdist.digests.sha256 === dl.sha256 : null,
    licensePath,
    licenseDeclared: licMeta,
    licenseSha256,
    downloadUrl: sdist.url,
    mode: plan.mode,
  }
}

async function acquireStandard(plan) {
  const dest = join(STANDARDS, `${plan.id}.html`)
  const dl = await downloadToFile(plan.standard.url, dest, { maxBytes: 5 * 1024 * 1024 })
  if (!dl.ok) {
    return {
      acquisitionStatus: 'BLOCKED',
      releaseVersion: plan.standard.versionLabel,
      blockReason: dl.error,
      mode: plan.mode,
    }
  }
  return {
    acquisitionStatus: 'ACQUIRED',
    releaseVersion: plan.standard.versionLabel,
    tag: null,
    commit: null,
    archivePath: `upstream/standards/${plan.id}.html`,
    sha256: dl.sha256,
    bytes: dl.bytes,
    licensePath: null,
    documentationUrl: plan.standard.url,
    acquiredAt: new Date().toISOString(),
    mode: plan.mode,
  }
}

async function acquireSdk(plan) {
  const meta = {
    id: plan.id,
    kind: plan.sdk.kind,
    platform: process.platform,
    recordedAt: new Date().toISOString(),
    xcodebuild: null,
    swift: null,
    note: plan.notes || null,
  }
  // probe already done in preflight — re-read env report
  const env = JSON.parse(readFileSync(envReportPath, 'utf8'))
  meta.xcodebuild = env.host?.xcodebuild || null
  meta.swift = env.host?.swift || null

  if (plan.sdk.kind === 'xctest') {
    const blocked = process.platform === 'win32' || !meta.xcodebuild
    const dest = join(SDK_META, 'U29-XCTest.json')
    writeFileSync(dest, JSON.stringify(meta, null, 2) + '\n')
    if (blocked) {
      return {
        acquisitionStatus: 'BLOCKED',
        releaseVersion: null,
        tag: null,
        commit: null,
        archivePath: `upstream/sdk-metadata/U29-XCTest.json`,
        sha256: sha256File(dest),
        blockReason: 'SDK_REQUIRES_MACOS_XCODE',
        mode: plan.mode,
        notes: 'Metadata recorded; FOSS source tree not applicable.',
      }
    }
    return {
      acquisitionStatus: 'ACQUIRED',
      releaseVersion: meta.xcodebuild,
      archivePath: `upstream/sdk-metadata/U29-XCTest.json`,
      sha256: sha256File(dest),
      mode: plan.mode,
    }
  }
  return { acquisitionStatus: 'BLOCKED', blockReason: 'UNKNOWN_SDK', mode: plan.mode }
}

const only = process.env.PHASE03_ONLY
  ? new Set(process.env.PHASE03_ONLY.split(',').map((s) => s.trim()).filter(Boolean))
  : null

const results = []
// When PHASE03_ONLY set, merge with previous acquisition report for non-selected ids
const prevReport = existsSync(join(EVIDENCE, 'ACQUISITION-REPORT.json'))
  ? JSON.parse(readFileSync(join(EVIDENCE, 'ACQUISITION-REPORT.json'), 'utf8'))
  : null

for (const plan of ACQUIRE_PLANS) {
  if (only && !only.has(plan.id)) {
    const cached = join(CACHE, `${plan.id}.acquisition.json`)
    if (existsSync(cached)) {
      results.push(JSON.parse(readFileSync(cached, 'utf8')))
      continue
    }
  }
  process.stdout.write(`${plan.id} ${plan.name} … `)
  log({ event: 'ACQUIRE_ONE', id: plan.id, mode: plan.mode })
  let result
  try {
    if (plan.mode === 'GITHUB_TAG_ARCHIVE' || plan.mode === 'GITHUB_COMMIT_ARCHIVE') {
      result = await acquireGithub(plan)
    } else if (plan.mode === 'PYPI_SDIST') {
      result = await acquirePypi(plan)
    } else if (plan.mode === 'STANDARD_DOC') {
      result = await acquireStandard(plan)
    } else if (plan.mode === 'SDK_METADATA') {
      result = await acquireSdk(plan)
    } else {
      result = { acquisitionStatus: 'BLOCKED', blockReason: 'UNKNOWN_MODE', mode: plan.mode }
    }
  } catch (err) {
    result = { acquisitionStatus: 'BLOCKED', blockReason: String(err?.message || err), mode: plan.mode }
  }

  const record = {
    id: plan.id,
    name: plan.name,
    coreComponent: plan.coreComponent,
    sourceVerified: true,
    ...result,
    versionLocked: false,
    integrityVerified: false,
    buildVerified: false,
    nativeTestsVerified: false,
    freeDiskBytesAfter: freeDiskBytes(),
    evidence: [`evidence/phase03/EXECUTION-LOG.jsonl#${plan.id}`],
    updatedAt: new Date().toISOString(),
  }
  writeFileSync(join(CACHE, `${plan.id}.acquisition.json`), JSON.stringify(record, null, 2) + '\n')
  results.push(record)
  console.log(record.acquisitionStatus + (record.blockReason ? ` (${record.blockReason})` : ''))
}

const acquired = results.filter((r) => r.acquisitionStatus === 'ACQUIRED').length
const blocked = results.filter((r) => r.acquisitionStatus === 'BLOCKED').length

const report = {
  id: 'ACQUISITION-REPORT',
  phase: 'PHASE_03',
  updatedAt: new Date().toISOString(),
  required: 34,
  acquired,
  blocked,
  classified: 34,
  results: results.map((r) => ({
    id: r.id,
    name: r.name,
    mode: r.mode,
    acquisitionStatus: r.acquisitionStatus,
    releaseVersion: r.releaseVersion,
    tag: r.tag,
    commit: r.commit,
    archivePath: r.archivePath,
    sha256: r.sha256,
    blockReason: r.blockReason || null,
  })),
  note: 'ACQUIRED means real bytes on disk. BLOCKED is explicit — no fake source trees.',
}

writeFileSync(join(EVIDENCE, 'ACQUISITION-REPORT.json'), JSON.stringify(report, null, 2) + '\n')
log({ event: 'ACQUIRE_DONE', acquired, blocked })
console.log(`\nAcquired ${acquired}/34; blocked ${blocked}/34`)
// Partial acquisition is expected under disk gates — do not fail the process unless zero acquired
if (acquired === 0) process.exitCode = 1
