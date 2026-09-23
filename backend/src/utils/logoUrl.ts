/**
 * 统一 Logo URL 为可 GET 的绝对 URL
 *
 * 约定：所有返回给前端的 logo 必须为可访问的 URL 字符串；
 * 字段与前端一致：project.logo.url、project.logoUrl。
 * 相对路径（/web/token-logos/、/api/image-proxy）在此转为基于 DOMAIN 的绝对 URL。
 */

import type { Maybe } from '../constants/chainAddresses.js'
import { config } from '../config/env.js'
import { isLikelyTokenLogoUrlString } from 'utilities/src/tokens/tokenLogoUrl.js'

/**
 * 将相对或已是绝对的 logo URL 转为前端可 GET 的绝对 URL。
 * - 已是 http(s) 的：原样返回
 * - 以 / 开头的：拼上 config.domain（无尾斜杠）
 * - data:、空：原样返回或 null
 * - 裸 symbol（如 `ETH`）：null，由 getLogoUrlForToken 走原生/assets 回退
 */
export function getAbsoluteLogoUrl(url: Maybe<string>): string | null {
  if (!url || typeof url !== 'string' || !url.trim()) {return null}
  const trimmed = url.trim()
  if (!isLikelyTokenLogoUrlString(trimmed)) {return null}
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed)
      const host = parsed.hostname.toLowerCase()
      if ((host === '127.0.0.1' || host === 'localhost') && parsed.pathname.startsWith('/web/')) {
        return `${parsed.pathname}${parsed.search}${parsed.hash}`
      }
    } catch {
      // not a valid absolute URL; fall through
    }
    return trimmed
  }
  if (trimmed.startsWith('data:')) {return trimmed}
  if (trimmed.startsWith('/web/')) {
    return trimmed
  }
  const base = (config.domain || 'http://localhost:3000').replace(/\/+$/, '')
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${base}${path}`
}

/**
 * Logo URL safe for GraphQL / API responses. Never returns bare symbols (e.g. `ETH`).
 * Prefer this over `getAbsoluteLogoUrl(url) ?? url`, which would pass invalid raw strings through.
 */
export function resolveClientLogoUrl(url: Maybe<string>): string | null {
  return getAbsoluteLogoUrl(url)
}
