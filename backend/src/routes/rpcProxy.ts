/**
 * RPC 代理：将前端的 JSON-RPC 请求转发到后端配置的 RPC（QuickNode / Fallback）
 *
 * 用途：本地开发时前端不直接连 QuickNode，改为请求后端 /api/rpc?chainId=1，
 * 由后端用 QUICKNODE_ENDPOINT_NAME + TOKEN 转发，避免 token 暴露在浏览器。
 *
 * 请求：POST /api/rpc?chainId=1
 * Body：标准 JSON-RPC（单条或 batch）
 * 响应：原样返回上游 RPC 的 JSON  body
 */

import type { Request, Response } from 'express'
import { ALL_CHAIN_IDS, MAINNET_CHAIN_ID } from '../constants/chainAddresses.js'
import logger from '../utils/logger.js'
import { getRpcUrl } from '../utils/rpc.js'

/** 允许的 chainId：与前端 ALL_CHAIN_IDS 一致，确保前端任意链的 /api/rpc 请求均可被接受；无 RPC URL 时由 getRpcUrl 返回 null 并响应 502。 */
const RPC_PROXY_CHAIN_IDS = new Set(ALL_CHAIN_IDS as readonly number[])

/** 解析请求中的 chainId：空串、null、undefined 或非数字 → 主网 1；否则按 Number(value)。为 getQuicknodeEndpointUrl / RPC 请求统一语义，可被其他路由复用。 */
export function normalizeChainIdFromRequest(value: unknown): number {
  if (value === '' || value == null) return MAINNET_CHAIN_ID
  const n = Number(value)
  return Number.isNaN(n) ? MAINNET_CHAIN_ID : n
}

function parseChainId(value: unknown): number | null {
  if (value === '' || value == null) return MAINNET_CHAIN_ID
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

    const rpcUrl = getRpcUrl(chainId)
    if (!rpcUrl) {
      return res.status(502).json({
        error: 'Bad Gateway',
        detail: `No RPC URL configured for chainId ${chainId}. Set QUICKNODE_* or RPC_URL_${chainId} in server env.`,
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
      const upstream = await fetch(rpcUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      })
      const text = await upstream.text()
      res.status(upstream.status).set('Content-Type', upstream.headers.get('content-type') || 'application/json')
      return res.send(text)
    } catch (err) {
      logger.warn('[rpc-proxy] Forward failed', { chainId, rpcUrl: rpcUrl.replace(/\/[^/]+$/, '/***'), error: err instanceof Error ? err.message : String(err) })
      return res.status(502).json({
        error: 'Bad Gateway',
        detail: err instanceof Error ? err.message : 'RPC forward failed',
      })
    }
  }
}
