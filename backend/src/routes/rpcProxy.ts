/**
 * RPC 代理：将前端的 JSON-RPC 请求转发到后端配置的 RPC（QuickNode / Fallback）
 *
 * 与前端类型与行为一致：
 * - 前端 apps/web wagmiConfig：默认直连 `getOrderedJsonRpcHttpUrls(chain.id)`；仅当 `REACT_APP_RPC_USE_BACKEND_PROXY=true` 时为 POST /api/rpc?chainId={id}，Body 为 JSON-RPC 2.0（jsonrpc、method 必填）。
 * - 后端 getOrderedRpcUrls(chainId): string[] 与 packages/uniswap ChainRPCUrls.http 类型一致（string[]）；顺序 env → QuickNode → Default → Fallback。
 * - 允许的 chainId 与前端 ALL_CHAIN_IDS（UniverseChainId[]）一致。
 *
 * 请求：POST /api/rpc?chainId=1，Body：标准 JSON-RPC 2.0（含 jsonrpc、method）。
 * 响应：原样返回上游 RPC 的 JSON body，或 400/502。
 */

import type { Request, Response } from 'express'
import { ALL_CHAIN_IDS, MAINNET_CHAIN_ID } from '../constants/chainAddresses.js'
import { getLogger } from '../utils/logger.js'
import { getOrderedRpcUrls } from '../utils/rpcConfig.js'

/** 允许的 chainId 集合：与前端 packages/uniswap types.ts ALL_CHAIN_IDS（UniverseChainId[]）一致。 */
const RPC_PROXY_CHAIN_IDS = new Set(ALL_CHAIN_IDS as readonly number[])

/**
 * 单次转发到上游 RPC 的超时（毫秒）。不设时 Node fetch 可能对失败链路挂起极久，多 URL 串联会导致 100s+ 才返回 502。
 * 可通过环境变量 RPC_PROXY_FETCH_TIMEOUT_MS 覆盖（建议 8000–20000）。
 */
function getRpcProxyFetchTimeoutMs(): number {
  const raw = process.env.RPC_PROXY_FETCH_TIMEOUT_MS
  const n = raw != null && raw !== '' ? Number(raw) : 12000
  if (!Number.isFinite(n)) return 12000
  return Math.min(Math.max(Math.floor(n), 1000), 120000)
}

/** 其他路由用：缺省为主网。空串/null/undefined/非数字 → MAINNET_CHAIN_ID；合法数字 → 该数字。勿用于本 handler 的 query.chainId 解析。 */
export function normalizeChainIdFromRequest(value: unknown): number {
  if (value === '' || value == null) return MAINNET_CHAIN_ID
  const n = Number(value)
  return Number.isNaN(n) ? MAINNET_CHAIN_ID : n
}

/** 本 handler 专用：缺失/空串/null/非数字返回 null（400）；合法数字且属于 RPC_PROXY_CHAIN_IDS 才继续。与前端必传 chainId 的约定一致。 */
function parseChainId(value: unknown): number | null {
  if (value === undefined || value === '' || value === null) return null
  const n = Number(value)
  return Number.isNaN(n) ? null : n
}

export default function rpcProxyRouter() {
  return async (req: Request, res: Response) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method Not Allowed', detail: 'POST only' })
    }

    const chainId = parseChainId(req.query.chainId)
    if (chainId === null || !RPC_PROXY_CHAIN_IDS.has(chainId)) {
      return res.status(400).json({
        error: 'Bad Request',
        detail: `Valid query chainId required. Example: /api/rpc?chainId=1`,
        supportedChainIds: Array.from(RPC_PROXY_CHAIN_IDS),
      })
    }

    const orderedUrls = getOrderedRpcUrls(chainId)
    if (orderedUrls.length === 0) {
      return res.status(502).json({
        error: 'Bad Gateway',
        detail: `No RPC URL configured for chainId ${chainId}. Set QUICKNODE_* or FALLBACK_RPC_URLS in server env.`,
      })
    }

    let body: string
    if (typeof req.body === 'string') {
      body = req.body
    } else if (req.body && typeof req.body === 'object') {
      body = JSON.stringify(req.body)
    } else {
      return res.status(400).json({ error: 'Bad Request', detail: 'JSON-RPC body required' })
    }
    try {
      const parsed = JSON.parse(body) as { jsonrpc?: string; method?: string }
      if (!parsed || parsed.jsonrpc !== '2.0' || typeof parsed.method !== 'string') {
        return res.status(400).json({ error: 'Bad Request', detail: 'Invalid JSON-RPC 2.0: jsonrpc and method required' })
      }
    } catch {
      return res.status(400).json({ error: 'Bad Request', detail: 'JSON-RPC body must be valid JSON' })
    }

    const fetchTimeoutMs = getRpcProxyFetchTimeoutMs()
    let lastError: Error | null = null
    for (let i = 0; i < orderedUrls.length; i++) {
      const rpcUrl = orderedUrls[i]
      const ac = new AbortController()
      const timeoutId = setTimeout(() => ac.abort(), fetchTimeoutMs)
      try {
        const upstream = await fetch(rpcUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: ac.signal,
        })
        const text = await upstream.text()
        if (upstream.status >= 200 && upstream.status < 300) {
          res.status(upstream.status).set('Content-Type', upstream.headers.get('content-type') || 'application/json')
          return res.send(text)
        }
        lastError = new Error(`Upstream returned ${upstream.status}: ${text.slice(0, 200)}`)
        getLogger().warn('[rpc-proxy] Upstream non-2xx, trying next', {
          chainId,
          index: i,
          status: upstream.status,
          urlMask: rpcUrl.replace(/\/[^/]+$/, '/***'),
          snippet: text.slice(0, 160),
        })
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err))
        getLogger().warn('[rpc-proxy] Forward failed, trying next', {
          chainId,
          index: i,
          urlMask: rpcUrl.replace(/\/[^/]+$/, '/***'),
          error: lastError.message,
        })
      } finally {
        clearTimeout(timeoutId)
      }
    }
    getLogger().warn('[rpc-proxy] All RPC URLs failed', { chainId, tried: orderedUrls.length })
    return res.status(502).json({
      error: 'Bad Gateway',
      detail: lastError?.message ?? 'RPC forward failed',
    })
  }
}
