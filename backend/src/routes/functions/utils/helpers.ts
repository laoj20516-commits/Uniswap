/**
 * functions 共享逻辑
 * 对应 apps/web/functions 的 transformResponse、metaTagInjector 等
 */

import express from 'express'
import axios from 'axios'
import path from 'path'
import fs from 'fs'
import type { Data } from '../types.js'
import { getLogger } from '../../../utils/logger.js'
import { getRepoRootDir } from '../../../utils/runtimePaths.js'

export function getBaseUrl(): string {
  const url = process.env.META_PAGE_BASE_URL || process.env.REACT_APP_DOMAIN || process.env.DOMAIN
  if (url) {return url.replace(/\/$/, '')}
  return 'http://localhost:3000'
}

/**
 * Node（后端）拉取 webpack dev server 时，`localhost` 在 Windows 上常优先解析到 ::1，
 * 而 CRA 多监听 IPv4 → 连接失败 → 回退 public/index.html → 未替换的 %PUBLIC_URL%。
 * 对同源请求改用 127.0.0.1；并同时尝试原始 URL 与改写 URL。
 */
function indexHtmlFetchOrigins(baseUrl: string): string[] {
  const trimmed = baseUrl.replace(/\/$/, '')
  const out: string[] = [trimmed]
  try {
    const parsed = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`)
    if (parsed.hostname === 'localhost') {
      parsed.hostname = '127.0.0.1'
      out.push(parsed.origin)
    }
  } catch {
    // ignore malformed baseUrl
  }
  return [...new Set(out)]
}

/** Dev: short TTL (CRA HMR). Prod: longer; Workers also cache HTML at the edge. */
function indexHtmlCacheTtlMs(): number {
  const raw = Number.parseInt(process.env.META_INDEX_HTML_CACHE_TTL_MS ?? '', 10)
  if (Number.isFinite(raw) && raw >= 0) {
    return raw
  }
  return process.env.NODE_ENV === 'development' ? 30_000 : 300_000
}

/** Dev: fail fast to disk fallback instead of blocking meta SSR behind a busy webpack. */
function indexHtmlFetchTimeoutMs(): number {
  const raw = Number.parseInt(process.env.META_INDEX_HTML_FETCH_TIMEOUT_MS ?? '', 10)
  if (Number.isFinite(raw) && raw > 0) {
    return raw
  }
  return process.env.NODE_ENV === 'development' ? 3_000 : 20_000
}

/** Webpack-processed SPA shell — not CRA `public/index.html` (literal `%PUBLIC_URL%`). */
export function isProcessedSpaIndexHtml(html: string): boolean {
  if (!html || html.length <= 100) {
    return false
  }
  if (html.includes('%PUBLIC_URL%')) {
    return false
  }
  return html.includes('id="root"') || html.includes("id='root'")
}

type IndexHtmlCacheEntry = { html: string; expiresAt: number }
let indexHtmlCache: IndexHtmlCacheEntry | null = null
let indexHtmlInflight: Promise<string> | null = null

/** Test-only: drop in-process index.html cache / coalesced fetch. */
export function clearFetchIndexHtmlCacheForTests(): void {
  indexHtmlCache = null
  indexHtmlInflight = null
}

async function loadIndexHtmlUncached(): Promise<string> {
  const repoRoot = getRepoRootDir()
  const configuredPath = process.env.META_INDEX_HTML_PATH || process.env.WEB_INDEX_HTML_PATH
  const defaultIndexCandidates = [
    path.join(repoRoot, 'apps', 'web', 'build', 'index.html'),
    path.join(repoRoot, 'apps', 'web', 'public', 'index.html'),
  ]
  const baseUrl = getBaseUrl()
  // 优先从 baseUrl 拉取 index.html；失败再回退到本地 build。
  // 这样无需区分“开发/生产”，并且避免 hash 不一致导致的 Unexpected token '<'。
  if (baseUrl) {
    const origins = indexHtmlFetchOrigins(baseUrl)
    const timeout = indexHtmlFetchTimeoutMs()
    for (const origin of origins) {
      try {
        const res = await axios.get(`${origin}/`, {
          timeout,
          responseType: 'text',
          validateStatus: () => true,
        })
        if (res.status === 200 && typeof res.data === 'string' && isProcessedSpaIndexHtml(res.data)) {
          return res.data
        }
        if (res.status === 200 && typeof res.data === 'string' && res.data.includes('%PUBLIC_URL%')) {
          getLogger().debug('[functions] fetch index.html unprocessed (%PUBLIC_URL%)', { origin })
        }
        if (res.status !== 200) {
          getLogger().debug('[functions] fetch index.html non-200', { origin, status: res.status })
        }
      } catch (e) {
        getLogger().debug('[functions] Failed to fetch index.html from base URL (try next origin)', {
          origin,
          error: e instanceof Error ? e.message : String(e),
        })
      }
    }
    getLogger().debug('[functions] Failed to fetch index.html from base URL (using fallback)', { baseUrl, tried: origins })
  }
  // baseUrl 不可用时回退到本地 build / public — skip unprocessed CRA template.
  const diskFallbackPaths = [
    ...(configuredPath ? [configuredPath] : []),
    ...defaultIndexCandidates,
  ]
  const seenDiskPaths = new Set<string>()
  for (const candidatePath of diskFallbackPaths) {
    const resolved = path.resolve(candidatePath)
    if (seenDiskPaths.has(resolved)) {
      continue
    }
    seenDiskPaths.add(resolved)
    if (!fs.existsSync(resolved)) {
      continue
    }
    const diskHtml = fs.readFileSync(resolved, 'utf-8')
    if (isProcessedSpaIndexHtml(diskHtml)) {
      return diskHtml
    }
    getLogger().debug('[functions] skip unprocessed index.html disk fallback', { path: resolved })
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Loading...</title></head><body><div id="root"></div></body></html>`
}

/**
 * Load SPA shell for meta injection. Coalesces concurrent callers and caches briefly so
 * explore/tokens SSR does not re-fetch CRA/webpack on every request (local Slow Request source).
 */
export async function fetchIndexHtml(): Promise<string> {
  const now = Date.now()
  if (indexHtmlCache && indexHtmlCache.expiresAt > now) {
    return indexHtmlCache.html
  }
  if (indexHtmlInflight) {
    return indexHtmlInflight
  }
  indexHtmlInflight = loadIndexHtmlUncached()
    .then((html) => {
      if (isProcessedSpaIndexHtml(html)) {
        indexHtmlCache = { html, expiresAt: Date.now() + indexHtmlCacheTtlMs() }
      }
      return html
    })
    .finally(() => {
      indexHtmlInflight = null
    })
  return indexHtmlInflight
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function trimmedNonEmpty(value: unknown): string | undefined {
  if (value == null) {
    return undefined
  }
  const s = String(value).trim()
  return s.length > 0 ? s : undefined
}

/**
 * 须与 `apps/web/src/shared-cloud/metatags.ts` 中 `resolveMetaDescriptionContent` 保持行为一致（backend 不能引用 apps/web 源树，故重复实现）。
 */
function resolveMetaDescriptionContent(data: { description?: string; name?: string }): string | undefined {
  return trimmedNonEmpty(data.description) ?? trimmedNonEmpty(data.name)
}

/** buildMetaTags 接受的 payload，与前端 Data / MetaTagInjectorInput 兼容 */
type MetaPayload = Data & { description?: string }

export function buildBlockedPathsMetaTag(blockedPathsHeader?: string | null): string {
  const content = trimmedNonEmpty(blockedPathsHeader) ?? trimmedNonEmpty(process.env.BLOCKED_PATHS)
  if (!content) {
    return ''
  }
  return `<meta property="x:blocked-paths" content="${escapeAttr(content)}" data-rh="true">`
}

export function buildExplorePageMetaTags(
  data: MetaPayload | undefined,
  requestUrl: string,
  blockedPathsHeader?: string | null,
): string {
  return [data ? buildMetaTags(data, requestUrl) : '', buildBlockedPathsMetaTag(blockedPathsHeader)]
    .filter(Boolean)
    .join('\n    ')
}

export function buildMetaTags(data: MetaPayload, requestUrl: string): string {
  const title = escapeAttr(data.title)
  const image = escapeAttr(data.image)
  const url = escapeAttr(data.url || requestUrl)
  const descRaw = resolveMetaDescriptionContent(data)
  const desc = descRaw ? escapeAttr(descRaw) : ''
  return [
    desc ? `<meta name="description" content="${desc}" data-rh="true">` : '',
    `<meta property="og:title" content="${title}" data-rh="true">`,
    desc ? `<meta property="og:description" content="${desc}" data-rh="true">` : '',
    image ? `<meta property="og:image" content="${image}" data-rh="true">` : '',
    image ? `<meta property="og:image:width" content="1200" data-rh="true">` : '',
    image ? `<meta property="og:image:height" content="630" data-rh="true">` : '',
    image ? `<meta property="og:image:alt" content="${title}" data-rh="true">` : '',
    `<meta property="og:type" content="website" data-rh="true">`,
    `<meta property="og:url" content="${url}" data-rh="true">`,
    `<meta property="twitter:card" content="summary_large_image" data-rh="true">`,
    `<meta property="twitter:title" content="${title}" data-rh="true">`,
    image ? `<meta property="twitter:image" content="${image}" data-rh="true">` : '',
    image ? `<meta property="twitter:image:alt" content="${title}" data-rh="true">` : '',
  ]
    .filter(Boolean)
    .join('\n    ')
}

export function injectMetaIntoHtml(html: string, metaTags: string): string {
  const insert = `\n    ${metaTags}\n  `
  if (html.includes('</head>')) {return html.replace('</head>', `${insert}</head>`)}
  if (html.includes('<head>')) {return html.replace('<head>', `<head>${insert}`)}
  return html
}

export function buildRequestUrl(req: express.Request): string {
  const baseUrl = getBaseUrl()
  if (baseUrl) {return `${baseUrl}${req.originalUrl || req.url || '/'}`}
  const host = req.get('host') || req.get('x-forwarded-host') || 'localhost:4000'
  const protocol = req.get('x-forwarded-proto') || (req.secure ? 'https' : 'http')
  return `${protocol}://${host}${req.originalUrl || req.url || '/'}`
}
