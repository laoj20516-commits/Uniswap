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
type RpcErrorClass = 'timeout' | 'network_error' | 'upstream_5xx' | 'upstream_429' | 'upstream_4xx' | 'unknown'

type RpcProviderHealth = {
  consecutiveFailures: number
  circuitOpenUntilMs: number
  lastSuccessAtMs: number
  lastFailureAtMs: number
  lastLatencyMs: number
  lastErrorClass: RpcErrorClass | null
  lastStatus: number | null
}

const providerHealthByChain = new Map<number, Map<string, RpcProviderHealth>>()

function getRpcProxyNumberEnv(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name]
  const n = raw != null && raw !== '' ? Number(raw) : fallback
  if (!Number.isFinite(n)) {return fallback}
  return Math.min(Math.max(Math.floor(n), min), max)
}

function getRpcProxyFailThreshold(): number {
  return getRpcProxyNumberEnv('RPC_PROXY_FAIL_THRESHOLD', 3, 1, 20)
}

function getRpcProxyCooldownMs(): number {
  return getRpcProxyNumberEnv('RPC_PROXY_COOLDOWN_MS', 30000, 1000, 300000)
}

function getRpcProxyNonMainnetDegradeFailThreshold(): number {
  return getRpcProxyNumberEnv('RPC_PROXY_NON_MAINNET_DEGRADE_FAIL_THRESHOLD', 2, 1, 20)
}

/**
 * 单次转发到上游 RPC 的超时（毫秒）。不设时 Node fetch 可能对失败链路挂起极久，多 URL 串联会导致 100s+ 才返回 502。
 * 默认 20s：跨境/慢网下 8s 易触发 Abort → 502 `This operation was aborted`；可用 RPC_PROXY_FETCH_TIMEOUT_MS 覆盖（建议 20000–60000）。
 */
function getRpcProxyFetchTimeoutMs(): number {
  return getRpcProxyNumberEnv('RPC_PROXY_FETCH_TIMEOUT_MS', 20000, 1000, 120000)
}

function toRetryAfterSeconds(retryAfterMs: number): string {
  // Retry-After for 503 should be integer seconds; round up so client doesn't retry too early.
  return String(Math.max(1, Math.ceil(retryAfterMs / 1000)))
}

/** 其他路由用：缺省为主网。空串/null/undefined/非数字 → MAINNET_CHAIN_ID；合法数字 → 该数字。勿用于本 handler 的 query.chainId 解析。 */
export function normalizeChainIdFromRequest(value: unknown): number {
  if (value === '' || value == null) {return MAINNET_CHAIN_ID}
  const n = Number(value)
  return Number.isNaN(n) ? MAINNET_CHAIN_ID : n
}

/** 本 handler 专用：缺失/空串/null/非数字返回 null（400）；合法数字且属于 RPC_PROXY_CHAIN_IDS 才继续。与前端必传 chainId 的约定一致。 */
function parseChainId(value: unknown): number | null {
  if (value === undefined || value === '' || value === null) {return null}
  const n = Number(value)
  return Number.isNaN(n) ? null : n
}

function getOrInitProviderHealth(chainId: number, rpcUrl: string): RpcProviderHealth {
  const chainMap = providerHealthByChain.get(chainId) ?? new Map<string, RpcProviderHealth>()
  if (!providerHealthByChain.has(chainId)) {
    providerHealthByChain.set(chainId, chainMap)
  }
  const existing = chainMap.get(rpcUrl)
  if (existing) {return existing}
  const initial: RpcProviderHealth = {
    consecutiveFailures: 0,
    circuitOpenUntilMs: 0,
    lastSuccessAtMs: 0,
    lastFailureAtMs: 0,
    lastLatencyMs: Number.POSITIVE_INFINITY,
    lastErrorClass: null,
    lastStatus: null,
  }
  chainMap.set(rpcUrl, initial)
  return initial
}

function classifyUpstreamStatus(status: number): RpcErrorClass {
  if (status === 429) {return 'upstream_429'}
  if (status >= 500) {return 'upstream_5xx'}
  if (status >= 400) {return 'upstream_4xx'}
  return 'unknown'
}

function classifyException(err: unknown): RpcErrorClass {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
  if (msg.includes('abort') || msg.includes('timeout')) {return 'timeout'}
  if (
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('fetch failed') ||
    msg.includes('socket')
  ) {
    return 'network_error'
  }
  return 'unknown'
}

function isRetryableErrorClass(errorClass: RpcErrorClass): boolean {
  return errorClass !== 'upstream_4xx'
}

function getUrlHost(rpcUrl: string): string {
  try {
    return new URL(rpcUrl).host
  } catch {
    return 'invalid-url'
  }
}

type AttemptCandidate = { rpcUrl: string; health: RpcProviderHealth; host: string; open: boolean }

function buildCandidates(chainId: number, orderedUrls: string[], nowMs: number): AttemptCandidate[] {
  const withHealth = orderedUrls.map((rpcUrl) => {
    const health = getOrInitProviderHealth(chainId, rpcUrl)
    return {
      rpcUrl,
      health,
      host: getUrlHost(rpcUrl),
      open: health.circuitOpenUntilMs > nowMs,
    }
  })
  const closed = withHealth.filter((c) => !c.open)
  const open = withHealth.filter((c) => c.open)

  const sortByHealth = (a: AttemptCandidate, b: AttemptCandidate): number => {
    if (a.health.consecutiveFailures !== b.health.consecutiveFailures) {
      return a.health.consecutiveFailures - b.health.consecutiveFailures
    }
    if (a.health.lastSuccessAtMs !== b.health.lastSuccessAtMs) {
      return b.health.lastSuccessAtMs - a.health.lastSuccessAtMs
    }
    return a.health.lastLatencyMs - b.health.lastLatencyMs
  }

  return [...closed.sort(sortByHealth), ...open.sort(sortByHealth)]
}

function markFailure(health: RpcProviderHealth, nowMs: number, errorClass: RpcErrorClass, status: number | null): void {
  health.consecutiveFailures += 1
  health.lastFailureAtMs = nowMs
  health.lastErrorClass = errorClass
  health.lastStatus = status
  if (isRetryableErrorClass(errorClass) && health.consecutiveFailures >= getRpcProxyFailThreshold()) {
    health.circuitOpenUntilMs = nowMs + getRpcProxyCooldownMs()
  }
}

function markSuccess(health: RpcProviderHealth, nowMs: number, latencyMs: number, status: number): void {
  health.consecutiveFailures = 0
  health.circuitOpenUntilMs = 0
  health.lastSuccessAtMs = nowMs
  health.lastLatencyMs = latencyMs
  health.lastErrorClass = null
  health.lastStatus = status
}

function shouldFastFailNonMainnet(
  chainId: number,
  candidates: AttemptCandidate[],
): { degrade: boolean; failingProviders: number; openProviders: number; retryAfterMs: number } {
  if (chainId === MAINNET_CHAIN_ID) {
    return { degrade: false, failingProviders: 0, openProviders: 0, retryAfterMs: 0 }
  }
  if (candidates.length === 0) {
    return { degrade: false, failingProviders: 0, openProviders: 0, retryAfterMs: 0 }
  }
  const failThreshold = getRpcProxyNonMainnetDegradeFailThreshold()
  const failingProviders = candidates.filter((c) => c.health.consecutiveFailures >= failThreshold).length
  const openProviders = candidates.filter((c) => c.open).length
  const nowMs = Date.now()
  const retryAfterMs = candidates.reduce((minRemaining, c) => {
    if (!c.open) {return minRemaining}
    const remaining = Math.max(0, c.health.circuitOpenUntilMs - nowMs)
    return Math.min(minRemaining, remaining)
  }, Number.POSITIVE_INFINITY)
  // Fast-fail only when a majority has already become unhealthy and all circuits are open.
  const degrade = failingProviders >= Math.ceil(candidates.length / 2) && openProviders === candidates.length
  return {
    degrade,
    failingProviders,
    openProviders,
    retryAfterMs: Number.isFinite(retryAfterMs) ? retryAfterMs : 0,
  }
}

/** test only */
export function __resetRpcProxyHealthStateForTests(): void {
  providerHealthByChain.clear()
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

    const nowMs = Date.now()
    const requestId = `${chainId}-${nowMs}-${Math.random().toString(16).slice(2, 8)}`
    const candidates = buildCandidates(chainId, orderedUrls, nowMs)
    const fetchTimeoutMs = getRpcProxyFetchTimeoutMs()
    const skippedOpen = candidates.filter((c) => c.open).length
    const degradeState = shouldFastFailNonMainnet(chainId, candidates)
    if (degradeState.degrade) {
      getLogger().warn('[rpc-proxy] Fast-fail degraded non-mainnet chain', {
        requestId,
        chainId,
        method: req.body?.method,
        rpcId: req.body?.id,
        tried: candidates.length,
        failingProviders: degradeState.failingProviders,
        openProviders: degradeState.openProviders,
        retryAfterMs: degradeState.retryAfterMs,
      })
      return res.status(503).set('Retry-After', toRetryAfterSeconds(degradeState.retryAfterMs)).json({
        error: 'Service Unavailable',
        code: 'CHAIN_RPC_DEGRADED',
        detail: `Chain ${chainId} RPC providers are temporarily unhealthy. Please retry shortly or switch networks.`,
        suggestion: 'Retry in a few seconds; if it persists, use another network temporarily.',
        retryAfterMs: degradeState.retryAfterMs,
      })
    }
    let lastError: Error | null = null

    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]!
      const { rpcUrl, health, host } = candidate
      const attemptStartedAt = Date.now()
      if (health.circuitOpenUntilMs > attemptStartedAt) {
        continue
      }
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
        const elapsedMs = Date.now() - attemptStartedAt
        if (upstream.status >= 200 && upstream.status < 300) {
          markSuccess(health, Date.now(), elapsedMs, upstream.status)
          getLogger().info('[rpc-proxy] Upstream success', {
            requestId,
            chainId,
            method: req.body?.method,
            rpcId: req.body?.id,
            attempt: i,
            host,
            status: upstream.status,
            elapsedMs,
            skippedOpenCircuits: skippedOpen,
          })
          res.status(upstream.status).set('Content-Type', upstream.headers.get('content-type') || 'application/json')
          return res.send(text)
        }
        const errorClass = classifyUpstreamStatus(upstream.status)
        markFailure(health, Date.now(), errorClass, upstream.status)
        lastError = new Error(`Upstream returned ${upstream.status}: ${text.slice(0, 200)}`)
        getLogger().warn('[rpc-proxy] Upstream non-2xx', {
          requestId,
          chainId,
          method: req.body?.method,
          rpcId: req.body?.id,
          attempt: i,
          host,
          timeoutMs: fetchTimeoutMs,
          status: upstream.status,
          elapsedMs,
          errorClass,
          consecutiveFailures: health.consecutiveFailures,
          circuitOpenUntilMs: health.circuitOpenUntilMs,
          snippet: text.slice(0, 160),
        })
      } catch (err) {
        const elapsedMs = Date.now() - attemptStartedAt
        const errorClass = classifyException(err)
        markFailure(health, Date.now(), errorClass, null)
        lastError = err instanceof Error ? err : new Error(String(err))
        getLogger().warn('[rpc-proxy] Forward failed', {
          requestId,
          chainId,
          method: req.body?.method,
          rpcId: req.body?.id,
          attempt: i,
          host,
          timeoutMs: fetchTimeoutMs,
          elapsedMs,
          errorClass,
          consecutiveFailures: health.consecutiveFailures,
          circuitOpenUntilMs: health.circuitOpenUntilMs,
          error: lastError.message,
        })
      } finally {
        clearTimeout(timeoutId)
      }
    }
    getLogger().warn('[rpc-proxy] All RPC URLs failed', {
      requestId,
      chainId,
      method: req.body?.method,
      rpcId: req.body?.id,
      tried: candidates.length,
      skippedOpenCircuits: skippedOpen,
      timeoutMs: fetchTimeoutMs,
    })
    return res.status(502).json({
      error: 'Bad Gateway',
      detail: lastError?.message ?? 'RPC forward failed',
    })
  }
}
