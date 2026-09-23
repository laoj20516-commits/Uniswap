import { getLogger } from '../utils/logger.js'
import {
  buildOfficialTradingApiAuthHeaders,
  getOfficialTradingApiQuoteUrl,
} from './officialQuoteParity.js'
import { getOfficialUnifiedRoutingQuoteUrl, getUnifiedRoutingQuoteProxyTimeoutMs } from './unifiedRoutingQuoteMode.js'

export type ProxyOfficialQuoteResult = {
  status: number
  body: unknown
}

/** 与 apps/web state/routing/slice.ts 一致：未传时使用 uniswap-web */
const DEFAULT_REQUEST_SOURCE = 'uniswap-web'

/** 本地 dev 请求常见 Origin/Referer；上游 gateway 往往只允许 app 域名，否则会 403 */
const OFFICIAL_APP_ORIGIN = 'https://app.uniswap.org'
const OFFICIAL_APP_REFERER = 'https://app.uniswap.org/'

function looksLikeLocalDevHttpUrl(value: string | undefined): boolean {
  if (!value?.trim()) {return true}
  const v = value.trim().toLowerCase()
  return (
    v.startsWith('http://localhost') ||
    v.startsWith('https://localhost') ||
    v.startsWith('http://127.0.0.1') ||
    v.startsWith('https://127.0.0.1') ||
    v.startsWith('http://[::1]') ||
    v.startsWith('https://[::1]') ||
    v.startsWith('http://0.0.0.0') ||
    /^https?:\/\/192\.168\.\d{1,3}\.\d{1,3}/.test(v) ||
    /^https?:\/\/10\.\d{1,3}\.\d{1,3}\.\d{1,3}/.test(v)
  )
}

function normalizeClientForwardForOfficialGateway(input: {
  origin?: string
  referer?: string
  userAgent?: string
  acceptLanguage?: string
  appVersion?: string
}): {
  origin?: string
  referer?: string
  userAgent?: string
  acceptLanguage?: string
  appVersion?: string
} {
  const originRaw = input.origin?.trim()
  const refererRaw = input.referer?.trim()
  const origin = looksLikeLocalDevHttpUrl(originRaw) ? OFFICIAL_APP_ORIGIN : originRaw
  const referer = looksLikeLocalDevHttpUrl(refererRaw) ? OFFICIAL_APP_REFERER : refererRaw
  if (origin !== originRaw || referer !== refererRaw) {
    getLogger().info('quoteOfficialProxy', 'normalizeClientForward', 'normalized Origin/Referer for upstream gateway', {
      from: { origin: originRaw, referer: refererRaw },
      to: { origin, referer },
    })
  }
  return {
    origin,
    referer,
    userAgent: input.userAgent?.trim(),
    acceptLanguage: input.acceptLanguage?.trim(),
    appVersion: input.appVersion?.trim(),
  }
}

function buildForwardHeaders(input: {
  universalRouterVersionHeader?: string
  requestSourceHeader?: string
  /** 来自浏览器的头，便于上游网关 / Cloudflare 识别（可选） */
  clientForward?: {
    origin?: string
    referer?: string
    userAgent?: string
    acceptLanguage?: string
    appVersion?: string
  }
}): Record<string, string> {
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-request-source': input.requestSourceHeader?.trim() || DEFAULT_REQUEST_SOURCE,
  }
  const ur = input.universalRouterVersionHeader?.trim()
  if (ur) {
    h['x-universal-router-version'] = ur
  }
  const cf = input.clientForward ? normalizeClientForwardForOfficialGateway(input.clientForward) : undefined
  if (cf) {
    if (cf.origin?.trim()) {h.Origin = cf.origin.trim()}
    if (cf.referer?.trim()) {h.Referer = cf.referer.trim()}
    if (cf.userAgent?.trim()) {h['User-Agent'] = cf.userAgent.trim()}
    if (cf.acceptLanguage?.trim()) {h['Accept-Language'] = cf.acceptLanguage.trim()}
    if (cf.appVersion?.trim()) {h['x-app-version'] = cf.appVersion.trim()}
  }
  Object.assign(h, buildOfficialTradingApiAuthHeaders())
  return h
}

/**
 * 将前端 Unified Routing 请求体原样 POST 至官方 URA（默认与 app 同为 …/quote；代码默认见 env `officialQuoteUrl`，通常为 interface.gateway 的 …/api/quote）。
 */
export async function proxyOfficialUnifiedRoutingQuote(input: {
  body: unknown
  universalRouterVersionHeader?: string
  /** 缺省与 app 一致为 uniswap-web */
  requestSourceHeader?: string
  clientForward?: {
    origin?: string
    referer?: string
    userAgent?: string
    acceptLanguage?: string
    appVersion?: string
  }
  /** 覆盖默认 URL（测试用） */
  urlOverride?: string
}): Promise<ProxyOfficialQuoteResult> {
  const url = input.urlOverride?.trim() || getOfficialUnifiedRoutingQuoteUrl()
  return proxyOfficialPostJson({
    url,
    body: input.body,
    universalRouterVersionHeader: input.universalRouterVersionHeader,
    requestSourceHeader: input.requestSourceHeader,
    clientForward: input.clientForward,
    logLabel: 'proxyOfficialUnifiedRoutingQuote',
  })
}

async function proxyOfficialPostJson(input: {
  url: string
  body: unknown
  universalRouterVersionHeader?: string
  requestSourceHeader?: string
  clientForward?: {
    origin?: string
    referer?: string
    userAgent?: string
    acceptLanguage?: string
    appVersion?: string
  }
  logLabel: string
}): Promise<ProxyOfficialQuoteResult> {
  const timeoutMs = getUnifiedRoutingQuoteProxyTimeoutMs()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const started = Date.now()
  try {
    const res = await fetch(input.url, {
      method: 'POST',
      headers: buildForwardHeaders({
        universalRouterVersionHeader: input.universalRouterVersionHeader,
        requestSourceHeader: input.requestSourceHeader,
        clientForward: input.clientForward,
      }),
      body: JSON.stringify(input.body),
      signal: controller.signal,
    })
    const text = await res.text()
    let body: unknown
    try {
      body = text ? JSON.parse(text) : {}
    } catch {
      body = {
        errorCode: 'UpstreamInvalidJson',
        detail: text.slice(0, 500),
      }
    }
    getLogger().info('quoteOfficialProxy', input.logLabel, 'upstream response', {
      url: input.url,
      status: res.status,
      ms: Date.now() - started,
    })
    return { status: res.status, body }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    getLogger().warn('quoteOfficialProxy', input.logLabel, 'failed', { url: input.url, msg })
    return {
      status: 502,
      body: {
        errorCode: 'UpstreamProxyError',
        detail: msg,
      },
    }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Trading API POST /v1/quote | /v1/indicative_quote — 原样转发至官方 gateway（字节级对齐）。
 */
export async function proxyOfficialTradingApiQuote(input: {
  operation: 'quote' | 'indicative_quote'
  body: unknown
  universalRouterVersionHeader?: string
  requestSourceHeader?: string
  clientForward?: {
    origin?: string
    referer?: string
    userAgent?: string
    acceptLanguage?: string
    appVersion?: string
  }
  urlOverride?: string
}): Promise<ProxyOfficialQuoteResult> {
  const url = input.urlOverride?.trim() || getOfficialTradingApiQuoteUrl(input.operation)
  return proxyOfficialPostJson({
    url,
    body: input.body,
    universalRouterVersionHeader: input.universalRouterVersionHeader,
    requestSourceHeader: input.requestSourceHeader,
    clientForward: input.clientForward,
    logLabel: 'proxyOfficialTradingApiQuote',
  })
}
