/**
 * 统一 Logo URL 为可 GET 的绝对 URL
 *
 * 约定：所有返回给前端的 logo 必须为可访问的 URL 字符串；
 * 字段与前端一致：project.logo.url、project.logoUrl。
 * 相对路径（/web/token-logos/、/api/image-proxy）在此转为基于 DOMAIN 的绝对 URL。
 */

import type { Maybe } from '../constants/chainAddresses.js'
import { config } from '../config/env.js'

/**
 * 将相对或已是绝对的 logo URL 转为前端可 GET 的绝对 URL。
 * - 已是 http(s) 的：原样返回
 * - 以 / 开头的：拼上 config.domain（无尾斜杠）
 * - data:、空：原样返回或 null
 */
export function getAbsoluteLogoUrl(url: Maybe<string>): string | null {
  if (!url || typeof url !== 'string' || !url.trim()) {return null}
  const trimmed = url.trim()
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {return trimmed}
  if (trimmed.startsWith('data:')) {return trimmed}
  const base = (config.domain || 'http://localhost:3000').replace(/\/+$/, '')
  const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return `${base}${path}`
}
