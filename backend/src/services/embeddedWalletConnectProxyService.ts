/**
 * EmbeddedWallet ConnectRPC：本地显式 handler，Unary 透明转发到上游（默认与 Connect /v2 网关同源：
 * `config.connectRpcProxy.productionGatewayUrl` + `/v2`）。不解析 proto，与 Evervault/网关 JSON 契约一致。
 * 设 `EMBEDDED_WALLET_LOCAL_STUB=true` 时由 `embeddedWalletLocalStub` 处理 Unary，不发起上游 fetch。
 *
 * 环境变量来源与全仓一致：根目录 `.env.defaults` 由入口 `loadEnvWithTier` → `loadRepoEnvDefaultsOnce` 注入；
 * `localDataPreference` / `USE_LOCAL_ONLY` 仅影响本地数据源策略，与网关 URL 无关。
 * 单测等仅 import 本模块的路径下，在解析上游前再调一次 `loadRepoEnvDefaultsOnce()`（幂等）。
 *
 * 本地开发对齐 Reown / 网关注册域名：
 * - `EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN`：转发时改写 `Origin`（及默认 `Referer`），减轻 localhost 的 `409 ACCESS_DENIED`。
 * - `X-Reown-Client-Id`：`EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID` 或 `REACT_APP_REOWN_CLIENT_ID`（与前端一致）。
 */
import type { Request, Response } from 'express'
import { config } from '../config/env.js'
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { getLogger } from '../utils/logger.js'
import { tryEmbeddedWalletLocalStub } from './embeddedWalletLocalStub.js'

function setEmbeddedWalletNoCacheHeaders(res: Response): void {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
  res.setHeader('Pragma', 'no-cache')
  res.setHeader('Expires', '0')
}

/** @uniswap/client-embeddedwallet EmbeddedWalletService Unary 方法名（与路径段一致） */
export const EMBEDDED_WALLET_UNARY_METHODS = new Set([
  'Challenge',
  'SecuredChallenge',
  'CreateWallet',
  'SignMessages',
  'SignTransactions',
  'WalletSignin',
  'SignTypedDataBatch',
  'ExportSeedPhrase',
  'DeleteAuthenticator',
  'DisconnectWallet',
  'RegisterNewAuthenticator',
  'ListAuthenticators',
])

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailers',
  'transfer-encoding',
  'upgrade',
])

/**
 * 上游 base（无尾斜杠），最终请求：
 * `{base}/uniswap.embeddedwallet.v1.EmbeddedWalletService/{Method}{query}`
 */
export function getEmbeddedWalletConnectUpstreamBase(): string {
  loadRepoEnvDefaultsOnce()
  const raw = process.env['EMBEDDED_WALLET_CONNECT_UPSTREAM_BASE']?.trim()
  if (raw) {
    return raw.replace(/\/$/, '')
  }
  const gatewayRaw =
    config.connectRpcProxy?.productionGatewayUrl?.replace(/\/$/, '') ||
    process.env['CONNECT_RPC_PRODUCTION_GATEWAY_URL']?.trim() ||
    'https://interface.gateway.uniswap.org'
  return `${gatewayRaw.replace(/\/$/, '')}/v2`
}

function pickForwardHeaders(req: Request): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) {continue}
    const lower = k.toLowerCase()
    if (lower === 'host' || lower === 'connection' || lower === 'content-length') {continue}
    const allow =
      lower.startsWith('connect-') ||
      lower === 'content-type' ||
      lower === 'accept' ||
      lower.startsWith('x-request-') ||
      lower === 'x-app-version' ||
      /** Reown / embedded wallet gateways may require this (align with frontend `REACT_APP_REOWN_CLIENT_ID`). */
      lower === 'x-reown-client-id' ||
      lower === 'origin' ||
      lower === 'referer' ||
      lower === 'cookie' ||
      lower === 'authorization' ||
      lower === 'user-agent'
    if (allow) {
      headers[k] = Array.isArray(v) ? v.join(', ') : v
    }
  }
  return headers
}

/**
 * 合并浏览器传入头与本地开发覆盖项。
 * - 默认转发 `Origin` / `Referer`（此前未转发会导致上游缺少来源信息）。
 * - 设 `EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN` 时改为 Reown/网关注册过的 HTTPS origin（如 `https://app.uniswap.org`），缓解 localhost 的 `ACCESS_DENIED`。
 * - Reown Client ID：`EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID` 优先，否则回退 `REACT_APP_REOWN_CLIENT_ID`（与根 `.env.defaults` 一致），写入 `X-Reown-Client-Id`。
 */
export function buildEmbeddedWalletUpstreamForwardHeaders(req: Request): Record<string, string> {
  loadRepoEnvDefaultsOnce()
  const headers = pickForwardHeaders(req)

  const forwardOrigin = process.env['EMBEDDED_WALLET_UPSTREAM_FORWARD_ORIGIN']?.trim().replace(/\/$/, '')
  if (forwardOrigin !== undefined && forwardOrigin !== '') {
    headers['Origin'] = forwardOrigin
    const refererOverride = process.env['EMBEDDED_WALLET_UPSTREAM_FORWARD_REFERER']?.trim()
    headers['Referer'] =
      refererOverride !== undefined && refererOverride !== '' ? refererOverride : `${forwardOrigin}/`
  }

  const reownId =
    process.env['EMBEDDED_WALLET_UPSTREAM_REOWN_CLIENT_ID']?.trim() ||
    process.env['REACT_APP_REOWN_CLIENT_ID']?.trim()
  if (reownId !== undefined && reownId !== '') {
    headers['X-Reown-Client-Id'] = reownId
  }

  return headers
}

function serializePostBody(req: Request): string | undefined {
  const method = req.method.toUpperCase()
  if (method !== 'POST') {return undefined}
  if (req.body == null) {return undefined}
  if (typeof req.body === 'string') {return req.body}
  if (Buffer.isBuffer(req.body)) {return req.body.toString('utf8')}
  return JSON.stringify(req.body)
}

/**
 * 将 Unary 请求转发到上游 Connect 端点，返回上游 status / headers / body 文本。
 */
export async function forwardEmbeddedWalletUnary(
  req: Request,
  methodName: string,
): Promise<{ status: number; headers: Record<string, string>; body: string; setCookie?: string[] }> {
  const stubbed = await tryEmbeddedWalletLocalStub(req, methodName)
  if (stubbed) {
    return stubbed
  }

  const base = getEmbeddedWalletConnectUpstreamBase()
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : ''
  const target = new URL(
    `uniswap.embeddedwallet.v1.EmbeddedWalletService/${methodName}${qs}`,
    `${base}/`,
  )

  const method = req.method.toUpperCase()
  if (!['GET', 'POST', 'OPTIONS'].includes(method)) {
    throw new Error(`Unsupported HTTP method for EmbeddedWallet forward: ${method}`)
  }

  const headers = buildEmbeddedWalletUpstreamForwardHeaders(req)
  const body = serializePostBody(req)
  if (body !== undefined && !headers['Content-Type'] && !headers['content-type']) {
    headers['Content-Type'] = 'application/json'
  }

  const timeoutMs = 120_000
  getLogger().debug('EmbeddedWallet Connect: forwarding Unary', { target: target.toString(), method })

  let res: globalThis.Response
  try {
    res = await fetch(target.toString(), {
      method,
      headers,
      body: method === 'POST' ? body : undefined,
      signal: AbortSignal.timeout(timeoutMs),
      redirect: 'manual',
    })
  } catch (e) {
    getLogger().error('EmbeddedWallet Connect: upstream fetch failed', {
      target: target.toString(),
      error: e instanceof Error ? e.message : String(e),
    })
    throw e
  }

  const text = await res.text()
  const outHeaders: Record<string, string> = {}
  res.headers.forEach((value: string, key: string) => {
    outHeaders[key] = value
  })
  const setCookie = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : undefined
  return { status: res.status, headers: outHeaders, body: text, setCookie }
}

/**
 * 将上游响应写回 Express；剥离 hop-by-hop；钱包 Unary 强制 no-cache。
 */
export function applyEmbeddedWalletForwardResponse(
  res: Response,
  forward: { status: number; headers: Record<string, string>; body: string; setCookie?: string[] },
): void {
  for (const [k, v] of Object.entries(forward.headers)) {
    if (k.toLowerCase() === 'set-cookie') {continue}
    if (HOP_BY_HOP_HEADERS.has(k.toLowerCase())) {continue}
    res.setHeader(k, v)
  }
  if (forward.setCookie && forward.setCookie.length > 0) {
    res.setHeader('set-cookie', forward.setCookie)
  }
  setEmbeddedWalletNoCacheHeaders(res)
  res.status(forward.status).send(forward.body)
}
