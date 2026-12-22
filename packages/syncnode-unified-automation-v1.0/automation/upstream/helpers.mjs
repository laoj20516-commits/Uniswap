import { createHash } from 'node:crypto'
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  statSync,
  readdirSync,
  copyFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { execFileSync } from 'node:child_process'

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const EVIDENCE = join(ROOT, 'evidence', 'phase03')
export const ARCHIVES = join(ROOT, 'upstream', 'source-archives')
export const CACHE = join(ROOT, 'upstream', 'source-cache')
export const LICENSES = join(ROOT, 'upstream', 'licenses')
export const STANDARDS = join(ROOT, 'upstream', 'standards')
export const SDK_META = join(ROOT, 'upstream', 'sdk-metadata')
export const VERSION_LOCK_DIR = join(ROOT, 'upstream', 'version-lock')
export const LOG = join(EVIDENCE, 'EXECUTION-LOG.jsonl')

export function ensureDirs() {
  for (const d of [EVIDENCE, ARCHIVES, CACHE, LICENSES, STANDARDS, SDK_META, VERSION_LOCK_DIR, join(ROOT, 'reports')]) {
    mkdirSync(d, { recursive: true })
  }
}

export function sha256File(path) {
  const h = createHash('sha256')
  h.update(readFileSync(path))
  return h.digest('hex')
}

export function sha256Buf(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

export function log(event) {
  mkdirSync(EVIDENCE, { recursive: true })
  writeFileSync(LOG, JSON.stringify({ ts: new Date().toISOString(), ...event }) + '\n', { flag: 'a' })
}

export function freeDiskBytes(targetPath = ROOT) {
  try {
    // Windows: powershell
    const out = execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `(Get-Item '${targetPath.substring(0, 2)}').PSDrive.Free`,
      ],
      { encoding: 'utf8' },
    )
    const n = Number(String(out).trim())
    return Number.isFinite(n) ? n : null
  } catch {
    return null
  }
}

export async function fetchJson(url, { timeoutMs = 30000 } = {}) {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'user-agent': 'SyncNode-Unified-Automation-Phase03/1.0',
        accept: 'application/vnd.github+json, application/json',
      },
    })
    const text = await res.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {
      json = null
    }
    return { ok: res.ok, status: res.status, json, text, url: res.url }
  } finally {
    clearTimeout(t)
  }
}

export async function downloadToFile(url, destPath, { maxBytes, timeoutMs = 300000 } = {}) {
  mkdirSync(dirname(destPath), { recursive: true })
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'user-agent': 'SyncNode-Unified-Automation-Phase03/1.0' },
    })
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP_${res.status}`, bytes: 0 }
    }
    const len = res.headers.get('content-length')
    if (len && maxBytes && Number(len) > maxBytes) {
      return { ok: false, status: res.status, error: 'SIZE_EXCEEDS_MAX', bytes: Number(len), contentLength: Number(len) }
    }
    const free = freeDiskBytes()
    if (free != null && len && free - Number(len) < 2 * 1024 * 1024 * 1024) {
      return { ok: false, status: res.status, error: 'INSUFFICIENT_DISK', bytes: Number(len), free }
    }
    const buf = Buffer.from(await res.arrayBuffer())
    if (maxBytes && buf.length > maxBytes) {
      return { ok: false, status: res.status, error: 'SIZE_EXCEEDS_MAX', bytes: buf.length }
    }
    if (free != null && free - buf.length < 2 * 1024 * 1024 * 1024) {
      return { ok: false, status: res.status, error: 'INSUFFICIENT_DISK', bytes: buf.length, free }
    }
    writeFileSync(destPath, buf)
    return { ok: true, status: res.status, bytes: buf.length, sha256: sha256Buf(buf), finalUrl: res.url }
  } catch (err) {
    return { ok: false, status: 0, error: String(err?.message || err), bytes: 0 }
  } finally {
    clearTimeout(t)
  }
}

/** Resolve tag → commit via GitHub API. */
export async function resolveGithubRef(owner, repo, { tag, commit }) {
  if (commit && /^[0-9a-f]{40}$/i.test(commit)) {
    return { commit: commit.toLowerCase(), tag: tag || null, source: 'pin' }
  }
  if (tag) {
    const tagRes = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/git/ref/tags/${encodeURIComponent(tag)}`)
    if (tagRes.ok && tagRes.json?.object) {
      let sha = tagRes.json.object.sha
      if (tagRes.json.object.type === 'tag') {
        const ann = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/git/tags/${sha}`)
        if (ann.ok && ann.json?.object?.sha) sha = ann.json.object.sha
      }
      return { commit: sha, tag, source: 'github-ref' }
    }
    // try releases/tags redirect via commit API
    const commitRes = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(tag)}`)
    if (commitRes.ok && commitRes.json?.sha) {
      return { commit: commitRes.json.sha, tag, source: 'github-commits-api' }
    }
  }
  return { commit: null, tag: tag || null, source: 'unresolved', error: tagResError(tag) }
}

function tagResError(tag) {
  return tag ? `UNRESOLVED_TAG:${tag}` : 'NO_REF'
}

export function extractLicenseFromArchiveHint(archivePath, licenseDest) {
  // Best-effort: if tar is available, extract first LICENSE* entry; else skip.
  try {
    const listing = execFileSync('tar', ['-tzf', archivePath], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
    const lines = listing.split(/\r?\n/).filter(Boolean)
    const lic = lines.find((l) => /\/LICENSE(\.|$)/i.test(l) || /\/LICENSE\.md$/i.test(l) || /\/COPYING$/i.test(l))
    if (!lic) return { ok: false, error: 'LICENSE_NOT_IN_ARCHIVE' }
    mkdirSync(dirname(licenseDest), { recursive: true })
    execFileSync('tar', ['-xzf', archivePath, '-C', dirname(licenseDest), '--strip-components', String(lic.split('/').length - 1), lic], {
      stdio: 'ignore',
    })
    // tar with strip is tricky — extract to temp name
    return { ok: false, error: 'USE_API_LICENSE' }
  } catch {
    return { ok: false, error: 'TAR_UNAVAILABLE' }
  }
}

export async function downloadGithubLicense(owner, repo, destPath) {
  const res = await fetchJson(`https://api.github.com/repos/${owner}/${repo}/license`)
  if (!res.ok || !res.json?.download_url) {
    return { ok: false, status: res.status, error: 'LICENSE_API_FAIL' }
  }
  const dl = await downloadToFile(res.json.download_url, destPath, { maxBytes: 2 * 1024 * 1024 })
  return {
    ok: dl.ok,
    spdx: res.json.license?.spdx_id || null,
    sha256: dl.sha256 || null,
    status: dl.status,
    error: dl.error || null,
  }
}

export function readPhase02Manifest() {
  const p = join(ROOT, 'SOURCE-MANIFEST.json')
  return JSON.parse(readFileSync(p, 'utf8'))
}

export function phase02InputHash() {
  const files = [
    'SOURCE-MANIFEST.json',
    'evidence/phase02/SOURCE-VERIFICATION-REPORT.json',
    'evidence/phase02/SHA256SUMS',
  ]
  const items = []
  for (const rel of files) {
    const abs = join(ROOT, rel)
    if (!existsSync(abs)) {
      items.push({ rel, present: false })
      continue
    }
    items.push({ rel, present: true, sha256: sha256File(abs) })
  }
  return items
}
