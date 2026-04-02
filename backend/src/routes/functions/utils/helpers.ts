/**
 * functions 共享逻辑
 * 对应 apps/web/functions 的 transformResponse、metaTagInjector 等
 */

import express from 'express'
import axios from 'axios'
import path from 'path'
import fs from 'fs'
import type { Data } from '../types.js'
import logger from '../../../utils/logger.js'
import { getRepoRootDir, resolveFirstExistingPath } from '../../../utils/runtimePaths.js'

export function getBaseUrl(): string {
  const url = process.env.META_PAGE_BASE_URL || process.env.REACT_APP_DOMAIN || process.env.DOMAIN
  if (url) return url.replace(/\/$/, '')
  return 'http://localhost:3000'
}

export async function fetchIndexHtml(): Promise<string> {
  const repoRoot = getRepoRootDir()
  const configuredPath = process.env.META_INDEX_HTML_PATH || process.env.WEB_INDEX_HTML_PATH
  const isProduction = process.env.NODE_ENV === 'production'
  const defaultIndexCandidates = isProduction
    ? [
        path.join(repoRoot, 'apps', 'web', 'build', 'index.html'),
        path.join(repoRoot, 'apps', 'web', 'public', 'index.html'),
      ]
    : [
        path.join(repoRoot, 'apps', 'web', 'public', 'index.html'),
        path.join(repoRoot, 'apps', 'web', 'build', 'index.html'),
      ]
  const webBuildPath =
    resolveFirstExistingPath(
      [
        configuredPath || '',
        ...defaultIndexCandidates,
      ].filter(Boolean),
    ) ?? defaultIndexCandidates[0]
  const baseUrl = getBaseUrl()
  // 优先从 baseUrl 拉取 index.html；失败再回退到本地 build。
  // 这样无需区分“开发/生产”，并且避免 hash 不一致导致的 Unexpected token '<'。
  if (baseUrl) {
    try {
      const res = await axios.get(`${baseUrl}/`, {
        timeout: 10000,
        responseType: 'text',
        validateStatus: () => true,
      })
      if (res.status === 200 && typeof res.data === 'string') return res.data
    } catch (e) {
      logger.debug('[functions] Failed to fetch index.html from base URL (using fallback)', {
        baseUrl,
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }
  // baseUrl 不可用时回退到本地 build
  if (fs.existsSync(webBuildPath)) {
    return fs.readFileSync(webBuildPath, 'utf-8')
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Loading...</title></head><body><div id="root"></div></body></html>`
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
  if (html.includes('</head>')) return html.replace('</head>', `${insert}</head>`)
  if (html.includes('<head>')) return html.replace('<head>', `<head>${insert}`)
  return html
}

export function buildRequestUrl(req: express.Request): string {
  const baseUrl = getBaseUrl()
  if (baseUrl) return `${baseUrl}${req.originalUrl || req.url || '/'}`
  const host = req.get('host') || req.get('x-forwarded-host') || 'localhost:4000'
  const protocol = req.get('x-forwarded-proto') || (req.secure ? 'https' : 'http')
  return `${protocol}://${host}${req.originalUrl || req.url || '/'}`
}
