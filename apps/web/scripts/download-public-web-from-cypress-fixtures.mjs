/**
 * 从 Cypress JSON fixtures 递归收集 `https://…` URL，经白名单与
 * {@link packages/utilities/src/format/webMirrorPath.ts resolveWebMirrorFilesystemRelativePath}
 * 同构逻辑映射到 `apps/web/public/web/{host}/…`，再 GET 写入磁盘。
 *
 * - `top_tokens.json` 等含 `logoUrl` / `Image.url` 的 GraphQL fixture 价值最高。
 * - `quick_token_balances.json` 等仅有 token id、无 logo 字段的 fixture 不会产生可下资源（扫了也无害）。
 * - `--profile=extended` 额外扫描 NFT / Meld fixture 文件；可下 host 与 `uriToHttpUrls` 中 mirror 前缀一致。
 *
 * Run (from repo root or apps/web):
 *   node apps/web/scripts/download-public-web-from-cypress-fixtures.mjs
 *   node apps/web/scripts/download-public-web-from-cypress-fixtures.mjs --profile=extended --force
 *   node apps/web/scripts/download-public-web-from-cypress-fixtures.mjs --profile=extended --concurrency=2
 *     （NFT 图床 i.seadn.io / c.neevacdn.net 易 RST：降并发 + 脚本内已加 Referer/加长重试）
 *   HTTPS_PROXY=http://127.0.0.1:7890 node …/download-public-web-from-cypress-fixtures.mjs --profile=extended
 *   node apps/web/scripts/download-public-web-from-cypress-fixtures.mjs --fixtures=cypress/fixtures/top_tokens.json --dry-run
 *
 * @see packages/utilities/src/format/webMirrorPath.ts
 * @see apps/web/scripts/download-public-web-github-mirrors.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

import { getAppsWebRoot } from './utils/repoPaths.mjs'

/** 与 `webMirrorPath.ts` 一致 */
const PUBLIC_WEB_ROOT_PATH_PREFIX = '/web/'

const INVALID_FILENAME_CHARS = /[*?<>|:"\\]/g

function sanitizePathSegment(segment) {
  return segment.replace(INVALID_FILENAME_CHARS, '_')
}

function hasParentDirTraversal(relativePath) {
  return relativePath.split('/').some((s) => s === '..')
}

function isUnsafePublicWebMirrorRelativePath(rel) {
  return !rel || rel.includes('..')
}

function relativePathUnderWebMount(pathAfterWeb) {
  const normalized = pathAfterWeb.replace(/^\/+/, '')
  if (!normalized) {
    return null
  }
  if (hasParentDirTraversal(normalized)) {
    return null
  }
  const sanitized = normalized.split('/').map(sanitizePathSegment).join('/')
  return sanitized || null
}

/**
 * 与 `packages/utilities/src/format/webMirrorPath.ts` 中
 * `resolveWebMirrorFilesystemRelativePath` 保持行为一致（HTTPS /web/ 前缀 / ipfs / //）。
 */
function resolveWebMirrorFilesystemRelativePath(input) {
  const trimmed = String(input).trim()
  if (!trimmed) {
    return null
  }

  if (trimmed.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
    return relativePathUnderWebMount(trimmed.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
  }

  let normalized = trimmed
  if (normalized.startsWith('ipfs://')) {
    const hash = normalized.replace(/^ipfs:\/\/?(?:ipfs\/)?/, '')
    normalized = `https://ipfs.io/ipfs/${hash}`
  }
  if (normalized.startsWith('//')) {
    normalized = `https:${normalized}`
  }

  if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
    return null
  }

  try {
    const u = new URL(normalized)
    if (u.pathname.startsWith(PUBLIC_WEB_ROOT_PATH_PREFIX)) {
      return relativePathUnderWebMount(u.pathname.slice(PUBLIC_WEB_ROOT_PATH_PREFIX.length))
    }
    const pathPart = u.pathname.startsWith('/') ? u.pathname.slice(1) : u.pathname
    const sanitized = pathPart.split('/').map(sanitizePathSegment).join('/')
    const host = sanitizePathSegment(u.host)
    if (!host) {
      return null
    }
    if (hasParentDirTraversal(sanitized)) {
      return null
    }
    return sanitized ? `${host}/${sanitized}` : host
  } catch {
    return null
  }
}

/** 与 `uriToHttpUrls`（dedupeHttps）prepend 的 mirror host 对齐 */
const HOSTS_ALLOWED = new Set([
  'raw.githubusercontent.com',
  'coin-images.coingecko.com',
  'assets.coingecko.com',
  'i.seadn.io',
  'c.neevacdn.net',
  'openseauserdata.com',
  'images-currency.meld.io',
  'images-country.meld.io',
  'token-icons.s3.amazonaws.com',
])

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'ico'])

const FETCH_HEADERS_BASE = {
  Accept: 'image/png,image/webp,image/svg+xml,image/*;q=0.8,*/*;q=0.5',
  'Accept-Language': 'en-US,en;q=0.9',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

/** OpenSea / Neeva CDN 常对无 Referer 的脚本请求 RST 或返回空体；补浏览器式跨站图片请求头 */
const OPENSEA_CDN_HOSTS = new Set(['i.seadn.io', 'c.neevacdn.net'])

function fetchHeadersForUrl(urlStr) {
  let host = ''
  try {
    host = new URL(urlStr).hostname.toLowerCase()
  } catch {
    return { ...FETCH_HEADERS_BASE }
  }
  if (!OPENSEA_CDN_HOSTS.has(host)) {
    return { ...FETCH_HEADERS_BASE }
  }
  return {
    ...FETCH_HEADERS_BASE,
    Referer: 'https://opensea.io/',
    Origin: 'https://opensea.io',
    'Sec-Fetch-Dest': 'image',
    'Sec-Fetch-Mode': 'no-cors',
    'Sec-Fetch-Site': 'cross-site',
  }
}

function isOpenseaCdnHost(urlStr) {
  try {
    return OPENSEA_CDN_HOSTS.has(new URL(urlStr).hostname.toLowerCase())
  } catch {
    return false
  }
}

const DEFAULT_FIXTURES_CORE = [
  'cypress/fixtures/top_tokens.json',
  'cypress/fixtures/token_projects.json',
  'cypress/fixtures/search_token_dai.json',
  'cypress/fixtures/search_token_eth.json',
  'cypress/fixtures/search_token_usdc.json',
  'cypress/fixtures/simple_token_usdc.json',
  'cypress/fixtures/uni_token.json',
]

const DEFAULT_FIXTURES_EXTENDED_EXTRA = [
  'cypress/fixtures/mini-portfolio/nfts.json',
  'cypress/fixtures/fiatOnRamp/supported-tokens.json',
  'cypress/fixtures/fiatOnRamp/supported-fiat-currencies.json',
]

function parseArg(name, def) {
  const p = process.argv.find((a) => a.startsWith(`${name}=`))
  if (!p) {
    return def
  }
  return p.slice(name.length + 1)
}

function parseArgInt(name, def) {
  const raw = parseArg(name, '')
  if (raw === '') {
    return def
  }
  const n = Number.parseInt(String(raw), 10)
  return Number.isFinite(n) && n > 0 ? n : def
}

function collectHttpsStrings(value, out) {
  if (value === null || value === undefined) {
    return
  }
  if (typeof value === 'string') {
    if (value.startsWith('https://') && value.length < 4096) {
      out.add(value.trim())
    }
    return
  }
  if (Array.isArray(value)) {
    for (const x of value) {
      collectHttpsStrings(x, out)
    }
    return
  }
  if (typeof value === 'object') {
    for (const k of Object.keys(value)) {
      collectHttpsStrings(value[k], out)
    }
  }
}

function hostnameOf(urlStr) {
  try {
    return new URL(urlStr).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function pathnameExtensionLower(urlStr) {
  try {
    const p = new URL(urlStr).pathname.toLowerCase()
    const m = p.match(/\.([a-z0-9]+)$/)
    return m ? m[1] : ''
  } catch {
    return ''
  }
}

function shouldDownloadUrl(urlStr, includeNonImages) {
  const ext = pathnameExtensionLower(urlStr)
  if (includeNonImages) {
    return true
  }
  if (!ext) {
    return false
  }
  return IMAGE_EXT.has(ext)
}

function hostAllowed(hostname) {
  if (!hostname || hostname === 'localhost' || hostname.endsWith('.local')) {
    return false
  }
  return HOSTS_ALLOWED.has(hostname)
}

async function fetchOnce(url) {
  const res = await fetch(url, { redirect: 'follow', headers: fetchHeadersForUrl(url) })
  if (!res.ok) {
    return { ok: false, status: res.status, url }
  }
  const buf = Buffer.from(await res.arrayBuffer())
  if (buf.length < 8) {
    return { ok: false, status: 'empty', url }
  }
  return { ok: true, buf, url }
}

async function fetchWithRetries(url, attempts) {
  const n = attempts ?? (isOpenseaCdnHost(url) ? 6 : 3)
  let last
  for (let i = 0; i < n; i++) {
    try {
      last = await fetchOnce(url)
      if (last.ok) {
        return last
      }
      const st = last?.status
      if (typeof st === 'number' && st >= 400 && st < 500 && st !== 429) {
        break
      }
    } catch (e) {
      last = { ok: false, status: e?.cause?.code ?? e?.message ?? 'error', url }
    }
    if (i < n - 1) {
      const base = isOpenseaCdnHost(url) ? 900 : 450
      const backoff = base * 2 ** i + Math.floor(Math.random() * 250)
      await new Promise((r) => setTimeout(r, backoff))
    }
  }
  return last
}

async function main() {
  const force = process.argv.includes('--force')
  const dryRun = process.argv.includes('--dry-run')
  const includeNonImages = process.argv.includes('--include-non-images')
  const profile = parseArg('--profile', 'core')
  if (profile !== 'core' && profile !== 'extended') {
    console.error('Invalid --profile (use core|extended)')
    process.exit(1)
  }

  const fixtureArg = parseArg('--fixtures', '')
  const fixtures = fixtureArg
    ? fixtureArg.split(',').map((s) => s.trim()).filter(Boolean)
    : [...DEFAULT_FIXTURES_CORE, ...(profile === 'extended' ? DEFAULT_FIXTURES_EXTENDED_EXTRA : [])]

  const appsWeb = getAppsWebRoot()
  const outRoot = path.join(appsWeb, 'public', 'web')

  const allUrls = new Set()
  for (const relFix of fixtures) {
    const abs = path.isAbsolute(relFix) ? relFix : path.join(appsWeb, relFix)
    if (!fs.existsSync(abs)) {
      console.warn('[missing]', abs)
      continue
    }
    const raw = fs.readFileSync(abs, 'utf8')
    let json
    try {
      json = JSON.parse(raw)
    } catch (e) {
      console.warn('[skip parse]', abs, e.message)
      continue
    }
    const found = new Set()
    collectHttpsStrings(json, found)
    for (const u of found) {
      allUrls.add(u)
    }
    console.log(`[scan] ${relFix} urls=${found.size}`)
  }

  /** rel -> fetchUrl */
  const byRel = new Map()
  let skippedHost = 0
  let skippedMirror = 0
  let skippedExt = 0

  for (const urlStr of allUrls) {
    const host = hostnameOf(urlStr)
    if (!hostAllowed(host)) {
      skippedHost += 1
      continue
    }
    if (!shouldDownloadUrl(urlStr, includeNonImages)) {
      skippedExt += 1
      continue
    }
    const rel = resolveWebMirrorFilesystemRelativePath(urlStr)
    if (!rel || isUnsafePublicWebMirrorRelativePath(rel)) {
      skippedMirror += 1
      continue
    }
    if (!byRel.has(rel)) {
      byRel.set(rel, urlStr)
    }
  }

  console.log(
    `\n[plan] uniqueMirrorFiles=${byRel.size} skippedHost=${skippedHost} skippedExt=${skippedExt} badMirror=${skippedMirror} profile=${profile} dryRun=${dryRun}\n`,
  )

  if (dryRun) {
    for (const [rel, u] of byRel) {
      console.log('[dry]', rel, '<=', u)
    }
    return
  }

  const tasks = [...byRel.entries()]
  const CONCURRENCY = parseArgInt('--concurrency', 8)
  let ok = 0
  let skip = 0
  let fail = 0

  async function workOne(rel, fetchUrl) {
    const dest = path.join(outRoot, rel)
    if (!force && fs.existsSync(dest)) {
      return 'skip'
    }
    const got = await fetchWithRetries(fetchUrl)
    if (!got?.ok) {
      console.warn('[fail]', got?.status ?? '?', rel, '<=', fetchUrl)
      return 'fail'
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, got.buf)
    console.log('[ok]', rel, '<-', got.url)
    return 'ok'
  }

  for (let i = 0; i < tasks.length; i += CONCURRENCY) {
    const slice = tasks.slice(i, i + CONCURRENCY)
    const outcomes = await Promise.all(slice.map(([rel, u]) => workOne(rel, u)))
    for (const o of outcomes) {
      if (o === 'ok') {
        ok += 1
      } else if (o === 'skip') {
        skip += 1
      } else if (o === 'fail') {
        fail += 1
      }
    }
  }

  console.log(`\nDone. wrote=${ok} skipped=${skip} failed=${fail} outRoot=${outRoot}`)
  if (fail > 0) {
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
