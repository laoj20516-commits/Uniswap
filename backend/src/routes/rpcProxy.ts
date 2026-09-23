/**
 * RPC 代理：将前端的 JSON-RPC 请求转发到后端配置的 RPC（QuickNode / Fallback）
 *
 * 与前端类型与行为一致：
 * - 前端 apps/web wagmiConfig：默认直连 `getOrderedJsonRpcHttpUrls(chain.id)`；仅当 `REACT_APP_RPC_USE_BACKEND_PROXY=true` 时为 POST /api/rpc?chainId={id}，Body 为 JSON-RPC 2.0（jsonrpc、method 必填）。
 * - 后端 getOrderedRpcUrls(chainId): string[] 与 packages/uniswap ChainRPCUrls.http 类型一致（string[]）；顺序 env → QuickNode → Default → Fallback。
 * - 允许的 chainId 与前端 ALL_CHAIN_IDS（UniverseChainId[]）一致。
 *
 * 请求：POST /api/rpc?chainId=1，Body：标准 JSON-RPC 2.0（含 jsonrpc、method）。
 * query.chainId 省略/null/空串 → 主网（与 normalizeChainIdFromRequest / 前端默认链一致）。
 * 响应：原样返回上游 RPC 的 JSON body，或 400/502。
 */

import type { Request, Response } from 'express'
import { RpcProxyE2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import { ALL_CHAIN_IDS, MAINNET_CHAIN_ID } from '../constants/chainAddresses.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from '../e2e/backendProcessE2eTrace.js'
import { getLogger } from '../utils/logger.js'
import { getOrderedRemoteRpcUrls, getOrderedRpcUrls } from '../utils/rpcConfig.js'
import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'
import { withAnvilE2eLocalRpcGate } from '../utils/anvilE2eLocalRpcGate.js'
import {
  buildExclusiveUnprobedChainJsonRpcResult,
  isLoopbackRpcUrl,
  shouldProbeRpcInLocalAnvilExclusiveMode,
} from '../utils/localAnvilExclusiveRpc.js'

/** Prefer keyless publicnode hosts already present in a resolved URL list (never index a possibly-undefined map). */
export function preferPublicnodeRpcUrlsFirst(urls: readonly string[]): string[] {
  if (urls.length <= 1) {
    return [...urls]
  }
  const idx = urls.findIndex((url) => {
    try {
      const host = new URL(url).hostname.toLowerCase()
      return host === 'publicnode.com' || host.endsWith('.publicnode.com')
    } catch {
      return false
    }
  })
  if (idx <= 0) {
    return [...urls]
  }
  const preferred = urls[idx]!
  return [preferred, ...urls.filter((_, i) => i !== idx)]
}

function isQuickNodeRpcUrl(url: string): boolean {
  try {
    return new URL(url).hostname.toLowerCase().includes('quiknode.pro')
  } catch {
    return false
  }
}

/**
 * Exclusive Anvil remotes: try keyless/public endpoints before QuickNode.
 * Wallet eth_getCode fan-out (Zora/Avalanche) otherwise burns RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS
 * on a hung QN URL before reaching rpc.zora.energy / zora.drpc.org.
 */
export function preferKeylessPublicBeforeQuickNode(urls: readonly string[]): string[] {
  if (urls.length <= 1) {
    return [...urls]
  }
  const publicUrls = urls.filter((url) => !isQuickNodeRpcUrl(url))
  const quickNodeUrls = urls.filter((url) => isQuickNodeRpcUrl(url))
  if (quickNodeUrls.length === 0 || publicUrls.length === 0) {
    return [...urls]
  }
  return [...publicUrls, ...quickNodeUrls]
}

/** 允许的 chainId 集合：与前端 packages/uniswap types.ts ALL_CHAIN_IDS（UniverseChainId[]）一致。 */
const RPC_PROXY_CHAIN_IDS = new Set(ALL_CHAIN_IDS as readonly number[])

/**
 * Mainnet ENS Registry / Resolvers — local exclusive Anvil uses Anvil-first after
 * forkWarmup / connect warmup primes Registry storage; remotes are short failover only.
 * Observed under Playwright UniTags / Identicon / Send (`eth_call` via `/api/rpc`).
 *
 * Target allowlist alone is insufficient: many names use newer Public Resolvers
 * (e.g. hayden.eth → `0xf291…`) not in the legacy set. Match ENS selectors too.
 */
const ENS_MAINNET_ETH_CALL_TARGETS = new Set(
  [
    '0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e', // ENS Registry
    '0x084b1c3C81545d370f3634392De611CAaBFf8148', // Reverse Registrar (legacy)
    '0xa2C122Be93b0074270ebee7f6b7292C7deb45047', // Reverse Registrar
    '0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63', // Public Resolver (often used)
    '0x4976fb03C32e5B8cfe2b6cCB31c09Ba78EBaBa41', // Public Resolver
    '0xf29100983E058B709F3D539b0C765937B804AC15', // Public Resolver (hayden.eth / NameWrapper era)
    '0xce01f8eee7E479C928F8919abD53E553a36CeF67', // Universal Resolver
    '0x65770b5283117639760beA3F867b69b3697a91dd', // Universal Resolver (alternate)
  ].map((a) => a.toLowerCase()),
)

/** 4-byte selectors for ENS Registry / Public Resolver / Universal Resolver reads. */
const ENS_ETH_CALL_SELECTORS = new Set(
  [
    '0x0178b8bf', // resolver(bytes32)
    '0x3b3b57de', // addr(bytes32)
    '0xf1cb7e06', // addr(bytes32,uint256)
    '0x691f3431', // name(bytes32)
    '0x59d1d43c', // text(bytes32,string)
    '0x2ed24957', // ABI-encoded multicall used by some resolvers
    '0x9061b923', // resolve(bytes,bytes) Universal Resolver
    '0xcd42377d', // reverse(bytes) Universal Resolver variants
  ].map((s) => s.toLowerCase()),
)

type JsonRpcEthCallEnvelope = {
  method?: string
  params?: Array<{ to?: string; data?: string } | string>
}

function parseJsonRpcEthCallEnvelopes(body: string): JsonRpcEthCallEnvelope[] {
  try {
    const parsed = JSON.parse(body) as JsonRpcEthCallEnvelope | JsonRpcEthCallEnvelope[]
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}

function extractEthCallToAddresses(body: string): string[] {
  const out: string[] = []
  for (const entry of parseJsonRpcEthCallEnvelopes(body)) {
    if (entry?.method !== 'eth_call') {
      continue
    }
    const call = entry.params?.[0]
    if (call && typeof call === 'object' && typeof call.to === 'string') {
      out.push(call.to.toLowerCase())
    }
  }
  return out
}

function ethCallDataSelector(data: string | undefined): string | null {
  if (!data || typeof data !== 'string') {
    return null
  }
  const hex = data.trim().toLowerCase()
  if (!hex.startsWith('0x') || hex.length < 10) {
    return null
  }
  return hex.slice(0, 10)
}

function isEnsMainnetEthCallBody(body: string): boolean {
  const callTargets = extractEthCallToAddresses(body)
  if (callTargets.some((to) => ENS_MAINNET_ETH_CALL_TARGETS.has(to))) {
    return true
  }
  for (const entry of parseJsonRpcEthCallEnvelopes(body)) {
    if (entry?.method !== 'eth_call') {
      continue
    }
    const call = entry.params?.[0]
    if (!call || typeof call !== 'object') {
      continue
    }
    const selector = ethCallDataSelector(call.data)
    if (selector && ENS_ETH_CALL_SELECTORS.has(selector)) {
      return true
    }
  }
  return false
}

/** Diary / forensics: first eth_call `to` + 4-byte selector (batch → ethCallToCount). */
export function extractEthCallDiag(body: string): {
  ethCallTo?: string
  ethCallSelector?: string
  ethCallToCount?: number
} {
  const tos: string[] = []
  let selector = ''
  for (const entry of parseJsonRpcEthCallEnvelopes(body)) {
    if (entry?.method !== 'eth_call') {
      continue
    }
    const call = entry.params?.[0]
    if (!call || typeof call !== 'object') {
      continue
    }
    if (typeof call.to === 'string' && call.to.length > 0) {
      tos.push(call.to.toLowerCase())
    }
    if (!selector && typeof call.data === 'string' && call.data.length >= 10) {
      selector = call.data.slice(0, 10).toLowerCase()
    }
  }
  if (tos.length === 0 && !selector) {
    return {}
  }
  return {
    ...(tos[0] ? { ethCallTo: tos[0] } : {}),
    ...(tos.length > 1 ? { ethCallToCount: tos.length } : {}),
    ...(selector ? { ethCallSelector: selector } : {}),
  }
}

/**
 * JSON-RPC methods that do not trigger Anvil fork→Alchemy account/storage lazy fetches.
 * Keep them off `withAnvilE2eLocalRpcGate` so wallet-connect Multicall storms do not
 * queue trivial probes (diary 20260809-104155: web3_clientVersion ~6.9s Slow Request).
 */
const LIGHTWEIGHT_ANVIL_RPC_METHODS = new Set([
  'web3_clientVersion',
  'eth_blockNumber',
  'eth_chainId',
  'net_version',
  'eth_syncing',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  // Local Anvil account balance is O(1) once the EOA exists (forkWarmup / connect warmup).
  // Keep it off the gate so native balance probes do not serialize behind Multicall3 lazy fetches
  // the way production remotes serve eth_getBalance without queueing behind heavy eth_call.
  'eth_getBalance',
])

export function isLightweightAnvilRpcMethod(method: string | undefined): boolean {
  return typeof method === 'string' && LIGHTWEIGHT_ANVIL_RPC_METHODS.has(method)
}

/**
 * When Anvil-exclusive E2E is on, ENS eth_call prefers the pinned fork (SoT at fork block)
 * after `forkWarmup` primes ENS Registry storage, then a short remote failover list.
 *
 * Remotes-only previously burned ~28s when publicnode/QN/blastapi aborted under event-loop
 * load (diary 20260809-131607). Cap remotes at 2 and keep Anvil first for closed-loop parity.
 */
function resolveRpcUrlsForRequest(chainId: number, body: string): string[] {
  const ordered = getOrderedRpcUrls(chainId)
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    // Non-loopback chains (Zora, Avalanche without local fork): public before QuickNode.
    if (!ordered.some((url) => isLoopbackRpcUrl(url))) {
      return preferKeylessPublicBeforeQuickNode(ordered)
    }
  }
  if (chainId !== MAINNET_CHAIN_ID || !isLocalAnvilForkExclusiveQuoteMode()) {
    return ordered
  }
  const callTargets = extractEthCallToAddresses(body)
  if (callTargets.length === 0 || !isEnsMainnetEthCallBody(body)) {
    return ordered
  }
  const loopback = ordered.filter((url) => isLoopbackRpcUrl(url))
  const remote = preferPublicnodeRpcUrlsFirst(getOrderedRemoteRpcUrls(chainId)).slice(0, 2)
  if (loopback.length === 0) {
    return remote.length > 0 ? remote : ordered
  }
  if (remote.length === 0) {
    return loopback
  }
  return [...loopback, ...remote]
}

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

function getRpcProxyFailThreshold(errorClass?: RpcErrorClass): number {
  // Connect timeout / TLS / DNS: open circuit on first failure so Infura/QuickNode dead ends
  // do not burn 20s × N before publicnode/blastapi fallbacks (observed 48s+ 502s).
  if (errorClass === 'timeout' || errorClass === 'network_error') {
    return getRpcProxyNumberEnv('RPC_PROXY_CONNECT_FAIL_THRESHOLD', 1, 1, 20)
  }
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
 * 生产默认读 RPC_PROXY_FETCH_TIMEOUT_MS（.env.defaults 常为 30000）。
 * Exclusive Anvil 必须用独立 knobs，否则会继承生产 30s，Multicall3 可挂满 20s+（diary 20260809-093520）。
 */
export function getRpcProxyFetchTimeoutMs(rpcUrl?: string): number {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    // Remotes (Base / ENS tip): fail over quickly; do not inherit production 30s.
    if (rpcUrl && !isLoopbackRpcUrl(rpcUrl)) {
      return getRpcProxyNumberEnv('RPC_PROXY_REMOTE_FETCH_TIMEOUT_MS', 2500, 500, 15_000)
    }
    // Loopback Anvil only — never read RPC_PROXY_FETCH_TIMEOUT_MS here.
    return getRpcProxyNumberEnv('RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS', 8000, 1000, 15_000)
  }
  return getRpcProxyNumberEnv('RPC_PROXY_FETCH_TIMEOUT_MS', 20_000, 1000, 120_000)
}

function toRetryAfterSeconds(retryAfterMs: number): string {
  // Retry-After for 503 should be integer seconds; round up so client doesn't retry too early.
  return String(Math.max(1, Math.ceil(retryAfterMs / 1000)))
}

/**
 * FE/BE contract for optional chainId: nullish/empty/non-numeric → mainnet.
 * Matches wagmi default chain and other backend routes that omit chainId for Ethereum.
 */
export function normalizeChainIdFromRequest(value: unknown): number {
  if (value === '' || value == null) {return MAINNET_CHAIN_ID}
  const n = Number(value)
  return Number.isNaN(n) ? MAINNET_CHAIN_ID : n
}

/**
 * `/api/rpc` query.chainId: nullish/empty → mainnet (same as {@link normalizeChainIdFromRequest}).
 * Non-numeric garbage → null (400). Membership in RPC_PROXY_CHAIN_IDS is checked by the handler.
 */
function parseChainId(value: unknown): number | null {
  if (value === undefined || value === '' || value === null) {
    return MAINNET_CHAIN_ID
  }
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
  // Avoid Error.cause typings (needs lib es2022); mirror bridgeQuoteErrors / prefetch helpers.
  const causeUnknown =
    err instanceof Error && 'cause' in err ? (err as { cause?: unknown }).cause : undefined
  const causeMsg = causeUnknown instanceof Error ? causeUnknown.message.toLowerCase() : ''
  const combined = `${msg} ${causeMsg}`
  if (
    combined.includes('abort') ||
    combined.includes('timeout') ||
    combined.includes('und_err_connect_timeout')
  ) {
    return 'timeout'
  }
  if (
    combined.includes('econnreset') ||
    combined.includes('econnrefused') ||
    combined.includes('enotfound') ||
    combined.includes('fetch failed') ||
    combined.includes('socket') ||
    combined.includes('tls') ||
    combined.includes('cert')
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

type JsonRpcErrorPayload = { code?: number; message?: string }

function parseJsonRpcResponseBody(text: string): { error?: JsonRpcErrorPayload; result?: unknown } | null {
  try {
    const parsed = JSON.parse(text) as { error?: JsonRpcErrorPayload; result?: unknown }
    if (!parsed || typeof parsed !== 'object') {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** HTTP 200 with JSON-RPC `error` (e.g. Ankr 401 in body) should try the next upstream, not pass through. */
export function isRetryableJsonRpcError(error: JsonRpcErrorPayload | undefined): boolean {
  if (!error) {
    return false
  }
  const msg = (error.message ?? '').toLowerCase()
  if (
    msg.includes('unauthorized') ||
    msg.includes('authenticate') ||
    msg.includes('api key') ||
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('service unavailable') ||
    msg.includes('temporarily unavailable')
  ) {
    return true
  }
  const code = error.code
  return code === -32603 || code === -32000 || code === -32005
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

function markFailure(
  health: RpcProviderHealth,
  nowMs: number,
  errorClass: RpcErrorClass,
  status: number | null,
  rpcUrl?: string,
): void {
  health.consecutiveFailures += 1
  health.lastFailureAtMs = nowMs
  health.lastErrorClass = errorClass
  health.lastStatus = status
  if (!isRetryableErrorClass(errorClass)) {
    return
  }
  // Exclusive Anvil: a single AbortController timeout must not open the 30s circuit.
  // Loopback — Multicall load must not blackhole Anvil (diary 20260809-100913).
  // Remotes — wallet eth_getCode fan-out (Zora/Avalanche) otherwise opens every public
  // endpoint on the first abort and yields All RPC URLs failed / 502 for COOLDOWN_MS.
  if (rpcUrl && isLocalAnvilForkExclusiveQuoteMode() && errorClass === 'timeout') {
    if (isLoopbackRpcUrl(rpcUrl)) {
      return
    }
    // Remotes: require 2 consecutive timeouts before opening (fail threshold still applies after).
    if (health.consecutiveFailures < 2) {
      return
    }
  }
  if (health.consecutiveFailures >= getRpcProxyFailThreshold(errorClass)) {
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

/** Diary warn only when Completions are slow — every eth_call success was flooding traces as warn. */
function getRpcProxyCompletedSlowThresholdMs(): number {
  if (isLocalAnvilForkExclusiveQuoteMode()) {
    return getRpcProxyNumberEnv('RPC_PROXY_E2E_SLOW_MS', 2_000, 500, 120_000)
  }
  return getRpcProxyNumberEnv('RPC_PROXY_E2E_SLOW_MS', 5_000, 500, 120_000)
}

function emitRpcProxyHttpE2e(
  req: Request,
  input: {
    status: number
    code: string
    requestId: string
    startedAtMs: number
    chainId?: number
    message?: string
    extra?: Record<string, string | number | boolean | null>
  },
): void {
  const durationMs = Date.now() - input.startedAtMs
  const isFastSuccess =
    input.code === RpcProxyE2eIssueCode.Completed &&
    input.status >= 200 &&
    input.status < 300 &&
    durationMs < getRpcProxyCompletedSlowThresholdMs()
  if (isFastSuccess) {
    return
  }
  const headers = req.headers as Record<string, string | string[] | undefined>
  const requestId = resolveBackendE2eRequestId(headers, input.requestId)
  const correlationId = resolveBackendE2eCorrelationId(headers)
  const rpcMethod =
    typeof input.extra?.rpcMethod === 'string' && input.extra.rpcMethod.length > 0
      ? input.extra.rpcMethod
      : 'unknown'
  const ethCallTo =
    typeof input.extra?.ethCallTo === 'string' && input.extra.ethCallTo.length > 0
      ? input.extra.ethCallTo
      : undefined
  const ethCallSelector =
    typeof input.extra?.ethCallSelector === 'string' && input.extra.ethCallSelector.length > 0
      ? input.extra.ethCallSelector
      : undefined
  const slowCompletedDefault =
    input.code === RpcProxyE2eIssueCode.Completed
      ? `RPC proxy slow ${rpcMethod} chainId=${input.chainId ?? '?'}${
          ethCallTo ? ` to=${ethCallTo}` : ''
        }${ethCallSelector ? ` sel=${ethCallSelector}` : ''} (${durationMs}ms)`
      : undefined
  // Completed callers historically passed a generic success message; prefer the slow template
  // so diary WARNs include method / to / selector instead of "RPC proxy upstream success".
  const message =
    input.code === RpcProxyE2eIssueCode.Completed
      ? slowCompletedDefault ?? input.message
      : input.message ?? slowCompletedDefault
  emitBackendHttpE2eTrace({
    method: 'POST',
    url: req.originalUrl || req.url || '/api/rpc',
    status: input.status,
    durationMs,
    code: input.code,
    message,
    requestId,
    ...(correlationId ? { correlationId } : {}),
    severity: input.status >= 500 ? 'error' : 'warn',
    spanName: 'RPC proxy',
    spanOp: 'rpc.proxy',
    context: {
      ...(input.chainId != null ? { chainId: input.chainId } : {}),
      ...(input.extra ?? {}),
    },
  })
}

export default function rpcProxyRouter() {
  return async (req: Request, res: Response) => {
    const startedAtMs = Date.now()
    if (req.method !== 'POST') {
      emitRpcProxyHttpE2e(req, {
        status: 405,
        code: RpcProxyE2eIssueCode.BadRequest,
        requestId: `rpc_method_${startedAtMs}`,
        startedAtMs,
        message: 'POST only',
      })
      return res.status(405).json({ error: 'Method Not Allowed', detail: 'POST only' })
    }

    const chainId = parseChainId(req.query.chainId)
    if (chainId === null || !RPC_PROXY_CHAIN_IDS.has(chainId)) {
      emitRpcProxyHttpE2e(req, {
        status: 400,
        code: RpcProxyE2eIssueCode.BadRequest,
        requestId: `rpc_chain_${startedAtMs}`,
        startedAtMs,
        message: 'Valid query chainId required',
      })
      return res.status(400).json({
        error: 'Bad Request',
        detail: `Valid query chainId required. Example: /api/rpc?chainId=1`,
        supportedChainIds: Array.from(RPC_PROXY_CHAIN_IDS),
      })
    }

    const orderedUrls = getOrderedRpcUrls(chainId)
    if (orderedUrls.length === 0) {
      emitRpcProxyHttpE2e(req, {
        status: 502,
        code: RpcProxyE2eIssueCode.Failed,
        requestId: `rpc_nourl_${chainId}_${startedAtMs}`,
        startedAtMs,
        chainId,
        message: `No RPC URL configured for chainId ${chainId}`,
      })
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
      emitRpcProxyHttpE2e(req, {
        status: 400,
        code: RpcProxyE2eIssueCode.BadRequest,
        requestId: `rpc_body_${chainId}_${startedAtMs}`,
        startedAtMs,
        chainId,
        message: 'JSON-RPC body required',
      })
      return res.status(400).json({ error: 'Bad Request', detail: 'JSON-RPC body required' })
    }
    try {
      const parsed = JSON.parse(body) as { jsonrpc?: string; method?: string; id?: unknown }
      if (!parsed || parsed.jsonrpc !== '2.0' || typeof parsed.method !== 'string') {
        emitRpcProxyHttpE2e(req, {
          status: 400,
          code: RpcProxyE2eIssueCode.BadRequest,
          requestId: `rpc_jsonrpc_${chainId}_${startedAtMs}`,
          startedAtMs,
          chainId,
          message: 'Invalid JSON-RPC 2.0',
        })
        return res.status(400).json({ error: 'Bad Request', detail: 'Invalid JSON-RPC 2.0: jsonrpc and method required' })
      }
      // Expose for requestLogger Slow Request diary lines (HTTP layer otherwise omits JSON-RPC method).
      (req as { e2eJsonRpcMethod?: string }).e2eJsonRpcMethod = parsed.method

      // Mainnet-only exclusive Anvil: stub wallet fan-out on chains without a loopback pin
      // (diary: Base eth_getBalance Slow Request). eth_getCode/eth_call fall through to remotes
      // so Permit2 matches production on Avalanche/Polygon/etc.
      if (!shouldProbeRpcInLocalAnvilExclusiveMode(chainId)) {
        const synthetic = buildExclusiveUnprobedChainJsonRpcResult(parsed.method, chainId)
        if (synthetic != null) {
          getLogger().info(
            `[rpc-proxy] Exclusive Anvil skip non-loopback chain method=${parsed.method} chainId=${chainId}`,
            { chainId, method: parsed.method },
          )
          emitRpcProxyHttpE2e(req, {
            status: 200,
            code: RpcProxyE2eIssueCode.Completed,
            requestId: `rpc_exclusive_skip_${chainId}_${startedAtMs}`,
            startedAtMs,
            chainId,
            extra: { exclusiveUnprobed: true, rpcMethod: parsed.method },
          })
          return res.status(200).json({
            jsonrpc: '2.0',
            id: parsed.id ?? null,
            result: synthetic,
          })
        }
      }
    } catch {
      emitRpcProxyHttpE2e(req, {
        status: 400,
        code: RpcProxyE2eIssueCode.BadRequest,
        requestId: `rpc_json_${chainId}_${startedAtMs}`,
        startedAtMs,
        chainId,
        message: 'JSON-RPC body must be valid JSON',
      })
      return res.status(400).json({ error: 'Bad Request', detail: 'JSON-RPC body must be valid JSON' })
    }

    // Re-resolve after body is available so ENS eth_call can prefer Anvil-first (+ remote failover).
    const rpcUrlsForRequest = resolveRpcUrlsForRequest(chainId, body)
    if (rpcUrlsForRequest.length === 0) {
      emitRpcProxyHttpE2e(req, {
        status: 502,
        code: RpcProxyE2eIssueCode.Failed,
        requestId: `rpc_nourl2_${chainId}_${startedAtMs}`,
        startedAtMs,
        chainId,
        message: `No RPC URL configured for chainId ${chainId}`,
      })
      return res.status(502).json({
        error: 'Bad Gateway',
        detail: `No RPC URL configured for chainId ${chainId}. Set QUICKNODE_* or FALLBACK_RPC_URLS in server env.`,
      })
    }

    const nowMs = Date.now()
    const requestId = `${chainId}-${nowMs}-${Math.random().toString(16).slice(2, 8)}`
    const candidates = buildCandidates(chainId, rpcUrlsForRequest, nowMs)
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
      emitRpcProxyHttpE2e(req, {
        status: 503,
        code: RpcProxyE2eIssueCode.Degraded,
        requestId,
        startedAtMs,
        chainId,
        message: `Chain ${chainId} RPC providers are temporarily unhealthy`,
        extra: { retryAfterMs: degradeState.retryAfterMs },
      })
      return res.status(503).set('Retry-After', toRetryAfterSeconds(degradeState.retryAfterMs)).json({
        error: 'Service Unavailable',
        code: 'CHAIN_RPC_DEGRADED',
        detail: `Chain ${chainId} RPC providers are temporarily unhealthy. Please retry shortly or switch networks.`,
        suggestion: 'Retry in a few seconds; if it persists, use another network temporarily.',
        retryAfterMs: degradeState.retryAfterMs,
      })
    }
    let lastErrorMessage: string | undefined
    let lastFetchTimeoutMs = getRpcProxyFetchTimeoutMs()

    // Share the Anvil E2E concurrency gate with AlphaRouter / approval / create_swap simulate —
    // browser `/api/rpc` eth_call storms otherwise pile up on fork→Alchemy lazy fetches.
    // Gate applies only to loopback attempts so Base/ENS remotes do not occupy Anvil slots.
    for (let i = 0; i < candidates.length; i++) {
      const candidate = candidates[i]!
      const { rpcUrl, health, host } = candidate
      const attemptStartedAt = Date.now()
      if (health.circuitOpenUntilMs > attemptStartedAt) {
        continue
      }
      const fetchTimeoutMs = getRpcProxyFetchTimeoutMs(rpcUrl)
      lastFetchTimeoutMs = fetchTimeoutMs

      const attemptUpstream = async (): Promise<Response | null> => {
        // Measure upstream fetch only — attemptStartedAt is before the Anvil gate, so including
        // it attributed FE queue wait to "Anvil eth_call" (diary 20260809-175958 ~6.7s Slow).
        const fetchStartedAt = Date.now()
        const gateWaitMs = Math.max(0, fetchStartedAt - attemptStartedAt)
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
          const elapsedMs = Date.now() - fetchStartedAt
          if (upstream.status >= 200 && upstream.status < 300) {
            const jsonRpcBody = parseJsonRpcResponseBody(text)
            if (jsonRpcBody?.error && isRetryableJsonRpcError(jsonRpcBody.error)) {
              const errorClass: RpcErrorClass = 'upstream_4xx'
              markFailure(health, Date.now(), errorClass, upstream.status, rpcUrl)
              lastErrorMessage =
                `Upstream JSON-RPC error (${host}): ${jsonRpcBody.error.message ?? 'unknown'}`
              getLogger().warn('[rpc-proxy] Upstream JSON-RPC error (retrying next URL)', {
                requestId,
                chainId,
                method: req.body?.method,
                rpcId: req.body?.id,
                attempt: i,
                host,
                status: upstream.status,
                elapsedMs,
                errorClass,
                jsonRpcCode: jsonRpcBody.error.code,
                snippet: (jsonRpcBody.error.message ?? '').slice(0, 160),
                consecutiveFailures: health.consecutiveFailures,
              })
              return null
            }
            markSuccess(health, Date.now(), elapsedMs, upstream.status)
            const rpcMethod = typeof req.body?.method === 'string' ? req.body.method : ''
            const ethCallDiag = rpcMethod === 'eth_call' ? extractEthCallDiag(body) : {}
            const ethCallSuffix =
              ethCallDiag.ethCallTo != null
                ? ` ethCallTo=${ethCallDiag.ethCallTo}${
                    ethCallDiag.ethCallSelector ? ` sel=${ethCallDiag.ethCallSelector}` : ''
                  }${ethCallDiag.ethCallToCount != null ? ` count=${ethCallDiag.ethCallToCount}` : ''}`
                : ''
            getLogger().info(
              `[rpc-proxy] Upstream success method=${rpcMethod || 'unknown'} host=${host} elapsedMs=${elapsedMs}${
                gateWaitMs > 0 ? ` gateWaitMs=${gateWaitMs}` : ''
              }${ethCallSuffix}`,
              {
                requestId,
                chainId,
                method: rpcMethod || req.body?.method,
                rpcId: req.body?.id,
                attempt: i,
                host,
                status: upstream.status,
                elapsedMs,
                gateWaitMs,
                skippedOpenCircuits: skippedOpen,
                ...ethCallDiag,
              },
            )
            emitRpcProxyHttpE2e(req, {
              status: upstream.status,
              code: RpcProxyE2eIssueCode.Completed,
              requestId,
              startedAtMs,
              chainId,
              extra: {
                host,
                elapsedMs,
                gateWaitMs,
                rpcMethod,
                ...ethCallDiag,
              },
            })
            res.status(upstream.status).set('Content-Type', upstream.headers.get('content-type') || 'application/json')
            return res.send(text)
          }
          const errorClass = classifyUpstreamStatus(upstream.status)
          markFailure(health, Date.now(), errorClass, upstream.status, rpcUrl)
          lastErrorMessage = `Upstream returned ${upstream.status}: ${text.slice(0, 200)}`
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
          return null
        } catch (err) {
          const elapsedMs = Date.now() - fetchStartedAt
          const errorClass = classifyException(err)
          markFailure(health, Date.now(), errorClass, null, rpcUrl)
          lastErrorMessage = err instanceof Error ? err.message : String(err)
          const failedMethod = typeof req.body?.method === 'string' ? req.body.method : ''
          const failedEthCallDiag = failedMethod === 'eth_call' ? extractEthCallDiag(body) : {}
          const failedEthCallSuffix =
            failedEthCallDiag.ethCallTo != null
              ? ` ethCallTo=${failedEthCallDiag.ethCallTo}${
                  failedEthCallDiag.ethCallSelector
                    ? ` sel=${failedEthCallDiag.ethCallSelector}`
                    : ''
                }${
                  failedEthCallDiag.ethCallToCount != null
                    ? ` count=${failedEthCallDiag.ethCallToCount}`
                    : ''
                }`
              : ''
          getLogger().warn(
            `[rpc-proxy] Forward failed chainId=${chainId} host=${host} method=${failedMethod}${failedEthCallSuffix} error=${lastErrorMessage}`,
            {
              requestId,
              chainId,
              method: failedMethod || req.body?.method,
              rpcId: req.body?.id,
              attempt: i,
              host,
              timeoutMs: fetchTimeoutMs,
              elapsedMs,
              gateWaitMs,
              errorClass,
              consecutiveFailures: health.consecutiveFailures,
              circuitOpenUntilMs: health.circuitOpenUntilMs,
              error: lastErrorMessage,
              ...failedEthCallDiag,
            },
          )
          return null
        } finally {
          clearTimeout(timeoutId)
        }
      }

      // Gate bounds fork→Alchemy lazy eth_call storms only. Lightweight methods must not
      // queue behind Multicall3 (diary 20260809-104155: web3_clientVersion ~6.9s Slow Request).
      const rpcMethodForGate =
        typeof req.body?.method === 'string'
          ? req.body.method
          : (req as { e2eJsonRpcMethod?: string }).e2eJsonRpcMethod
      const useAnvilGate =
        isLocalAnvilForkExclusiveQuoteMode() &&
        isLoopbackRpcUrl(rpcUrl) &&
        !isLightweightAnvilRpcMethod(rpcMethodForGate)
      const sent = useAnvilGate ? await withAnvilE2eLocalRpcGate(attemptUpstream) : await attemptUpstream()
      if (sent) {
        return sent
      }
    }
    const failureDetail = lastErrorMessage ?? 'RPC forward failed'
    const failureMethod = typeof req.body?.method === 'string' ? req.body.method : ''
    const failureEthCallDiag = failureMethod === 'eth_call' ? extractEthCallDiag(body) : {}
    getLogger().warn('[rpc-proxy] All RPC URLs failed', {
      requestId,
      chainId,
      method: failureMethod || req.body?.method,
      rpcId: req.body?.id,
      tried: candidates.length,
      skippedOpenCircuits: skippedOpen,
      timeoutMs: lastFetchTimeoutMs,
      ...failureEthCallDiag,
    })
    emitRpcProxyHttpE2e(req, {
      status: 502,
      code: RpcProxyE2eIssueCode.Failed,
      requestId,
      startedAtMs,
      chainId,
      message: failureDetail,
      extra: { tried: candidates.length, skippedOpenCircuits: skippedOpen, ...failureEthCallDiag },
    })
    return res.status(502).json({
      error: 'Bad Gateway',
      detail: failureDetail,
    })
  }
}
