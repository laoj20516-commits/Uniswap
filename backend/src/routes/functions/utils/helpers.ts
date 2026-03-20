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
import { getRepoRootDir } from '../../../utils/runtimePaths.js'

export function getBaseUrl(): string {
  const url = process.env.META_PAGE_BASE_URL || process.env.REACT_APP_DOMAIN || process.env.DOMAIN
  if (url) return url.replace(/\/$/, '')
  return process.env.NODE_ENV === 'production' ? '' : 'http://localhost:3000'
}

export async function fetchIndexHtml(): Promise<string> {
  const webBuildPath = path.join(getRepoRootDir(), 'apps', 'web', 'build', 'index.html')
  // 开发环境优先读本地 build，避免依赖前端服务导致 "Failed to fetch index.html"
  if (process.env.NODE_ENV !== 'production' && fs.existsSync(webBuildPath)) {
    return fs.readFileSync(webBuildPath, 'utf-8')
  }
  const baseUrl = getBaseUrl()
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
  if (fs.existsSync(webBuildPath)) {
    return fs.readFileSync(webBuildPath, 'utf-8')
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Loading...</title></head><body><div id="root"></div></body></html>`
}

function escapeAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** buildMetaTags 接受的 payload，与前端 Data / MetaTagInjectorInput 兼容 */
type MetaPayload = Data & { description?: string }

export function buildMetaTags(data: MetaPayload, requestUrl: string): string {
  const title = escapeAttr(data.title)
  const image = escapeAttr(data.image)
  const url = escapeAttr(data.url || requestUrl)
  const desc = (data.name ?? data.description) ? escapeAttr(data.name ?? data.description ?? '') : ''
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
