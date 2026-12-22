import http from 'node:http';
import https from 'node:https';
import { JsonRpcProvider, StaticJsonRpcProvider } from '@ethersproject/providers';
import { getLogger } from './logger.js';
import { ChainId } from '../types/tradingApi.js';
import { ALL_CHAIN_IDS } from '../constants/chainAddresses.js';
import { checkQuickNodeConfig, getOrderedRpcUrls, getOrderedRpcUrlsForQuote } from './rpcConfig.js';

/**
 * Provider 注入：任意环境下均可为指定 chainId 注入自定义 provider，优先于 getRpcUrl。
 * 用途：单元测试注入 mock；生产/预发也可用于指定自定义 RPC 或代理。
 * 不调用时行为不变，仍走 getRpcUrl → JsonRpcProvider。
 */
let providerOverride: Map<number, JsonRpcProvider | object | null> | null = null;

/** One JsonRpcProvider per chainId+URL[+optional http timeout]; avoids orphaned HTTP sockets (Jest open handles, graceful shutdown). */
const cachedProvidersByKey = new Map<string, JsonRpcProvider>();

/** Sticky quote RPC URL after a successful eth_call / probe (skips broken primary on later quotes). */
const preferredQuoteRpcUrlByChainId = new Map<number, string>();

const QUOTE_RPC_PROBE_TIMEOUT_MS = 2_500;

export type CachedJsonRpcProviderOptions = {
  /**
   * @deprecated Prefer wall-clock `raceAgainstDeadline` and a single provider per URL.
   * A second Connection for the same host still shares Node `globalAgent` keep-alive sockets
   * (ethers v5 ConnectionInfo has no custom `agent`), which stacks Socket `error` listeners.
   * Prefer omitting this and sharing the default cache entry with quote.
   */
  httpTimeoutMs?: number
}

/**
 * Cache key: `chainId:url` (quote / default) or `chainId:url:t{ms}` (approval Connection timeout).
 * Same Map for quote + approval; timeout suffix isolates Connection budgets only.
 */
function providerCacheKey(chainId: number, rpcUrl: string, httpTimeoutMs?: number): string {
  if (httpTimeoutMs != null && Number.isFinite(httpTimeoutMs) && httpTimeoutMs > 0) {
    return `${chainId}:${rpcUrl}:t${Math.floor(httpTimeoutMs)}`
  }
  return `${chainId}:${rpcUrl}`
}

/** Extract RPC URL from a cache key (`chainId:url` or `chainId:url:t8000`). */
function rpcUrlFromProviderCacheKey(key: string): string {
  const withoutChain = key.slice(key.indexOf(':') + 1)
  const timeoutSuffix = withoutChain.match(/:t\d+$/)
  if (timeoutSuffix?.index != null) {
    return withoutChain.slice(0, timeoutSuffix.index)
  }
  return withoutChain
}

function orderQuoteRpcUrls(chainId: number, urls: string[]): string[] {
  const preferred = preferredQuoteRpcUrlByChainId.get(chainId);
  if (!preferred || !urls.includes(preferred)) {
    return urls;
  }
  return [preferred, ...urls.filter((url) => url !== preferred)];
}

function createCachedProvider(
  chainIdNum: number,
  chainIdEnum: ChainId,
  rpcUrl: string,
  options?: CachedJsonRpcProviderOptions,
): JsonRpcProvider {
  const cacheKey = providerCacheKey(chainIdNum, rpcUrl, options?.httpTimeoutMs);
  const cached = cachedProvidersByKey.get(cacheKey);
  if (cached) {
    return cached;
  }
  evictStaleProvidersForChain(chainIdNum, cacheKey);
  const network = {
    chainId: chainIdEnum,
    name: `chain-${chainIdEnum}`,
  };
  const timeoutMs = options?.httpTimeoutMs;
  // The chain is fixed per cache entry. A plain JsonRpcProvider re-sends eth_chainId before
  // every request, doubling round trips and stalling every concurrent call on one slow probe.
  const provider =
    timeoutMs != null && Number.isFinite(timeoutMs) && timeoutMs > 0
      ? new StaticJsonRpcProvider({ url: rpcUrl, timeout: Math.floor(timeoutMs) }, network)
      : new StaticJsonRpcProvider(rpcUrl, network);
  cachedProvidersByKey.set(cacheKey, provider);
  return provider;
}

/**
 * Shared JsonRpcProvider cache for quote + approval (and any eth_call path).
 * Prefer this over `new JsonRpcProvider` per request — ephemeral providers stack
 * Socket `error` listeners on keep-alive agents (MaxListenersExceededWarning).
 */
export function getOrCreateCachedJsonRpcProvider(
  chainId: number,
  rpcUrl: string,
  options?: CachedJsonRpcProviderOptions,
): JsonRpcProvider {
  return createCachedProvider(chainId, chainId as ChainId, rpcUrl, options);
}

/** Test helper: number of live cached providers (detect churn / leaks). */
export function getCachedRpcProviderCountForTests(): number {
  return cachedProvidersByKey.size;
}

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}

function errorField(error: unknown, key: 'code' | 'reason'): string {
  return error != null && typeof error === 'object' && key in error ? String(Reflect.get(error, key)) : ''
}

const TRANSPORT_ERROR_CODES = new Set(['SERVER_ERROR', 'TIMEOUT', 'NETWORK_ERROR'])
const TRANSPORT_ERROR_REASONS = new Set(['missing response', 'bad response', 'timeout'])

/**
 * ethers v5 wraps every failed `eth_call` as CALL_EXCEPTION "missing revert data", including an
 * endpoint that is down (no response, HTTP 4xx/5xx, timeout). The nested `error` tells them apart.
 */
function isTransportFailureInsideCallException(error: unknown): boolean {
  if (errorField(error, 'code') !== 'CALL_EXCEPTION' || error == null || typeof error !== 'object') {
    return false
  }
  const nested = 'error' in error ? error.error : undefined
  return (
    TRANSPORT_ERROR_CODES.has(errorField(nested, 'code')) &&
    TRANSPORT_ERROR_REASONS.has(errorField(nested, 'reason'))
  )
}

/**
 * Transport / provider failures should rotate quote RPC URLs.
 * Contract reverts / empty pool results must NOT rotate — the same call fails on every URL
 * and destroys keep-alive sockets (MaxListeners / force-exit under quote fan-out).
 */
export function isQuoteRpcRetryableError(error: unknown): boolean {
  const code = errorField(error, 'code')
  if (isTransportFailureInsideCallException(error)) {
    return true
  }
  if (
    code === 'CALL_EXCEPTION' ||
    code === 'UNPREDICTABLE_GAS_LIMIT' ||
    code === 'INVALID_ARGUMENT' ||
    code === 'UNSUPPORTED_OPERATION'
  ) {
    return false
  }

  const msg = getErrorMessage(error).toLowerCase();
  if (
    msg.includes('uninitialized') ||
    msg.includes('returned empty') ||
    msg.includes('empty/uninitialized') ||
    msg.includes('quoteexactinputsingle returned empty') ||
    msg.includes('quoteexactoutputsingle returned empty') ||
    msg.includes('execution reverted') ||
    msg.includes('call_exception') ||
    msg.includes('transaction reverted') ||
    msg.includes('missing revert data')
  ) {
    return false;
  }
  return true;
}

export function destroyJsonRpcProvider(provider: JsonRpcProvider): void {
  try {
    provider.removeAllListeners();
    const maybeDestroy = provider as JsonRpcProvider & {
      destroy?: () => void
      connection?: { destroy?: () => void; url?: string }
    };
    if (typeof maybeDestroy.connection?.destroy === 'function') {
      maybeDestroy.connection.destroy();
    }
    if (typeof maybeDestroy.destroy === 'function') {
      maybeDestroy.destroy();
    }
  } catch {
    /* ignore per-provider teardown */
  }
}

/**
 * Close Node HTTP(S) keep-alive sockets left after JsonRpcProvider.destroy().
 * Call only on process / worker shutdown — not on per-quote failover (would kill unrelated traffic).
 */
export function destroyHttpKeepAliveAgents(): void {
  try {
    http.globalAgent.destroy();
  } catch {
    /* ignore */
  }
  try {
    https.globalAgent.destroy();
  } catch {
    /* ignore */
  }
}

/**
 * Destroy keep-alive sockets for one RPC host (ethers v5 has no provider.destroy).
 * `idle` clears only pooled sockets: in-use ones carry other callers' requests to the same host,
 * and cutting them turns one caller's timeout into failures for every concurrent request.
 * `all` is for shutdown.
 */
export function destroyHttpKeepAliveSocketsForUrl(rpcUrl: string, scope: 'idle' | 'all' = 'all'): void {
  let parsed: URL
  try {
    parsed = new URL(rpcUrl)
  } catch {
    return
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return
  }
  const isHttps = parsed.protocol === 'https:'
  const agent = isHttps ? https.globalAgent : http.globalAgent
  const port = parsed.port || (isHttps ? '443' : '80')
  const hostname = parsed.hostname
  // Node Agent keys are typically `${host}:${port}:` (see agent.getName).
  const keyPrefixes = [`${hostname}:${port}:`, `${hostname}:${port}`]

  const buckets = scope === 'idle' ? [agent.freeSockets] : [agent.sockets, agent.freeSockets]
  for (const bucket of buckets) {
    if (bucket == null) {
      continue
    }
    // Node typings mark Agent socket maps as read-only; runtime mutation is required for teardown.
    const mutableBucket = bucket as unknown as Record<string, import('node:net').Socket[] | undefined>
    for (const key of Object.keys(mutableBucket)) {
      if (!keyPrefixes.some((prefix) => key === prefix || key.startsWith(prefix))) {
        continue
      }
      const sockets = mutableBucket[key]
      if (!Array.isArray(sockets)) {
        continue
      }
      for (const socket of [...sockets]) {
        try {
          socket.destroy()
        } catch {
          /* ignore per-socket teardown */
        }
      }
      Reflect.deleteProperty(mutableBucket, key)
    }
  }
}

/**
 * Drop every cached provider for this chainId+URL — default key and all `:t{ms}` variants.
 * Quote failover and approval failover both call this so Socket listeners / orphan eth_call
 * cannot linger on either Connection budget for a dead endpoint.
 */
export function destroyCachedProviderForUrl(chainId: number, rpcUrl: string): void {
  const prefix = `${chainId}:`;
  for (const [key, provider] of [...cachedProvidersByKey.entries()]) {
    if (!key.startsWith(prefix)) {
      continue;
    }
    if (rpcUrlFromProviderCacheKey(key) !== rpcUrl) {
      continue;
    }
    destroyJsonRpcProvider(provider);
    cachedProvidersByKey.delete(key);
  }
  if (preferredQuoteRpcUrlByChainId.get(chainId) === rpcUrl) {
    preferredQuoteRpcUrlByChainId.delete(chainId);
  }
  // ethers v5: Map + removeAllListeners is not enough — drop orphan keep-alive sockets for this host.
  destroyHttpKeepAliveSocketsForUrl(rpcUrl, 'idle');
}

/** Drop all cached providers for one chain (AlphaRouter route timeout / hung RPC). */
export function destroyRpcProvidersForChain(chainId: number): void {
  const prefix = `${chainId}:`;
  const urls = new Set<string>();
  for (const [key, provider] of cachedProvidersByKey) {
    if (key.startsWith(prefix)) {
      urls.add(rpcUrlFromProviderCacheKey(key));
      destroyJsonRpcProvider(provider);
      cachedProvidersByKey.delete(key);
    }
  }
  preferredQuoteRpcUrlByChainId.delete(chainId);
  for (const url of urls) {
    destroyHttpKeepAliveSocketsForUrl(url);
  }
}

/** Drop all cached default providers (graceful shutdown + Jest worker teardown). */
export function destroyAllRpcProviders(): void {
  const urls = new Set<string>();
  for (const [key, provider] of cachedProvidersByKey.entries()) {
    urls.add(rpcUrlFromProviderCacheKey(key));
    destroyJsonRpcProvider(provider);
  }
  cachedProvidersByKey.clear();
  preferredQuoteRpcUrlByChainId.clear();
  for (const url of urls) {
    destroyHttpKeepAliveSocketsForUrl(url);
  }
}

function evictStaleProvidersForChain(chainId: number, activeKey: string): void {
  const activeUrl = rpcUrlFromProviderCacheKey(activeKey);
  const prefix = `${chainId}:`;
  const urlsToSocketDestroy = new Set<string>();
  for (const [key, provider] of cachedProvidersByKey) {
    if (!key.startsWith(prefix) || key === activeKey) {
      continue;
    }
    // Keep timeout variants of the same URL; drop providers bound to other RPC URLs.
    if (rpcUrlFromProviderCacheKey(key) === activeUrl) {
      continue;
    }
    urlsToSocketDestroy.add(rpcUrlFromProviderCacheKey(key));
    destroyJsonRpcProvider(provider);
    cachedProvidersByKey.delete(key);
  }
  for (const url of urlsToSocketDestroy) {
    destroyHttpKeepAliveSocketsForUrl(url, 'idle');
  }
}

export function setRpcProviderOverride(
  chainId: number,
  provider: JsonRpcProvider | object | null
): void {
  if (!providerOverride) {providerOverride = new Map();}
  providerOverride.set(chainId, provider);
}

export function clearRpcProviderOverride(): void {
  providerOverride = null;
  destroyAllRpcProviders();
}

/** Clear inject-only overrides without destroying the shared provider cache. */
export function clearRpcProviderOverrideMap(): void {
  providerOverride = null;
}

/** True when `setRpcProviderOverride` was called for this chainId (including explicit null provider). */
export function hasRpcProviderOverrideSet(chainId: number): boolean {
  return providerOverride?.has(chainId) ?? false;
}

/** @deprecated 使用 setRpcProviderOverride */
export function setRpcProviderOverrideForTesting(
  chainId: number,
  provider: JsonRpcProvider | object | null
): void {
  setRpcProviderOverride(chainId, provider);
}

/** @deprecated 使用 clearRpcProviderOverride */
export function clearRpcProviderOverrideForTesting(): void {
  clearRpcProviderOverride();
}

/**
 * RPC Provider 与 URL 入口（唯一数据源：rpcConfig.getOrderedRpcUrls）
 *
 * 与前端 orderedTransportUrls 完全一致：env → QuickNode → Default → Fallback，由 rpcConfig 统一实现。
 * 使用 getRpcUrl / getRpcProviderByChainId 的功能：Trading API、报价与池子、GraphQL、swap 历史、permit2、脚本等。
 */

/**
 * 初始化 RPC 配置（启动时调用）
 *
 * 在服务器启动时记录 RPC 配置状态；可用性检查基于 getOrderedRpcUrls（与 rpcProxy 同源）。
 */
export function initializeRpcConfig(): void {
  const quicknodeConfig = checkQuickNodeConfig();

  if (quicknodeConfig.configured) {
    getLogger().info(`[rpc] ${quicknodeConfig.message}`);
    getLogger().info(`[rpc] QuickNode will be used in ordered RPC list for supported chains`);
  } else {
    getLogger().info(`[rpc] ${quicknodeConfig.message}`);
    getLogger().info(`[rpc] Fallback RPC URLs will be used (see rpcConfig.ts getOrderedRpcUrls)`);
  }

  const chainsToCheck: ChainId[] = [...ALL_CHAIN_IDS];
  const availableChains: number[] = [];
  const unavailableChains: number[] = [];

  for (const chainId of chainsToCheck) {
    if (hasRpcUrl(chainId)) {
      availableChains.push(chainId);
    } else {
      unavailableChains.push(chainId);
    }
  }

  if (availableChains.length > 0) {
    getLogger().info(`[rpc] RPC available for chains: ${availableChains.join(', ')}`);
  }
  if (unavailableChains.length > 0) {
    getLogger().warn(`[rpc] RPC not available for chains: ${unavailableChains.join(', ')}`);
  }
}

/**
 * 根据 chainId 返回对应的 JsonRpcProvider。
 *
 * 优先级：1) setRpcProviderOverride 注入的 provider；2) getOrderedRpcUrls(chainId)[0] 建 Provider。
 * 与前端 RPC 顺序一致（rpcConfig 唯一数据源）。
 */
export function getRpcProviderByChainId(chainId: ChainId | number, silent = true): JsonRpcProvider | null {
  const chainIdEnum = chainId as ChainId;
  const chainIdNum = Number(chainIdEnum);

  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    return override as JsonRpcProvider | null;
  }

  const rpcUrl = getRpcUrl(chainId);

  if (!rpcUrl) {
    if (!silent) {
      const loggedChains = (global as any).__rpcWarningLoggedChains || new Set<ChainId>();
      if (!loggedChains.has(chainIdEnum)) {
        getLogger().warn(
          `[rpc] Missing RPC URL for chainId ${chainIdEnum}. ` +
            `getOrderedRpcUrls returned empty. Set RPC_URL_${chainIdEnum} or QUICKNODE_* / fallback in rpcConfig.`
        );
        loggedChains.add(chainIdEnum);
        (global as any).__rpcWarningLoggedChains = loggedChains;
      }
    }
    return null;
  }

  try {
    // Shared Map with quote / approval (`getOrCreateCachedJsonRpcProvider`).
    return getOrCreateCachedJsonRpcProvider(chainIdNum, rpcUrl);
  } catch (error) {
    if (!silent) {
      getLogger().error(`Failed to create RPC provider for chainId ${chainIdEnum}:`, error);
    }
    return null;
  }
}

/**
 * 检查指定 chainId 是否有 RPC（override 或 getOrderedRpcUrls 非空）。
 */
export function hasRpcUrl(chainId: ChainId | number): boolean {
  const chainIdNum = Number(chainId);
  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    return override != null;
  }
  return getOrderedRpcUrls(chainId).length > 0;
}

/**
 * 获取当前链的默认 RPC URL：getOrderedRpcUrls(chainId)[0]（唯一数据源 rpcConfig）。
 *
 * 与前端类型一致：等价于「ChainRPCUrls.http[0]」或 orderedTransportUrls 对应的上游首 URL；返回 string | null（空数组时 null）。
 * setRpcProviderOverride 仅影响 getRpcProviderByChainId，本函数只返回该默认 URL。
 */
export function getRpcUrl(chainId: ChainId | number): string | null {
  const urls: string[] = getOrderedRpcUrls(chainId);
  const defaultUrl = urls[0];
  return defaultUrl ?? null;
}

/** Quote probes: prefers live RPC over pinned Anvil when tier-C subgraph-first is active. */
export function getRpcUrlForQuote(chainId: ChainId | number): string | null {
  const urls: string[] = orderQuoteRpcUrls(Number(chainId), getOrderedRpcUrlsForQuote(chainId));
  return urls[0] ?? null;
}

/**
 * Same as getRpcProviderByChainId but uses {@link getRpcUrlForQuote} for URL selection.
 * After {@link withQuoteRpcFallback} / {@link ensureQuoteRpcProvider} succeed, sticky URL is preferred.
 */
export function getRpcProviderByChainIdForQuote(chainId: ChainId | number, silent = true): JsonRpcProvider | null {
  const chainIdEnum = chainId as ChainId;
  const chainIdNum = Number(chainIdEnum);

  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    return override as JsonRpcProvider | null;
  }

  const rpcUrl = getRpcUrlForQuote(chainId);

  if (!rpcUrl) {
    if (!silent) {
      const loggedChains = (global as any).__rpcQuoteWarningLoggedChains || new Set<ChainId>();
      if (!loggedChains.has(chainIdEnum)) {
        getLogger().warn(
          `[rpc] Missing quote RPC URL for chainId ${chainIdEnum}. ` +
            `getOrderedRpcUrlsForQuote returned empty. Set RPC_URL_${chainIdEnum} or QUICKNODE_* / fallback in rpcConfig.`
        );
        loggedChains.add(chainIdEnum);
        (global as any).__rpcQuoteWarningLoggedChains = loggedChains;
      }
    }
    return null;
  }

  try {
    // Same cache entry as getRpcProviderByChainId when URL matches (no httpTimeoutMs).
    return getOrCreateCachedJsonRpcProvider(chainIdNum, rpcUrl);
  } catch (error) {
    if (!silent) {
      getLogger().error(`Failed to create quote RPC provider for chainId ${chainIdEnum}:`, error);
    }
    return null;
  }
}

/**
 * Run an eth_call-style operation across {@link getOrderedRpcUrlsForQuote}, sticking to the first success.
 * Use for V4 Quoter / StateView so a misconfigured primary (disabled Alchemy network, etc.) does not
 * fail the whole quote when fallbacks or local Anvil still work.
 */
export async function withQuoteRpcFallback<T>(
  chainId: ChainId | number,
  operation: (provider: JsonRpcProvider) => Promise<T>,
): Promise<T> {
  const chainIdEnum = chainId as ChainId;
  const chainIdNum = Number(chainIdEnum);

  if (providerOverride?.has(chainIdNum)) {
    const override = providerOverride.get(chainIdNum);
    if (!override) {
      throw new Error(`Quote RPC provider override is null for chainId ${chainIdNum}`);
    }
    return operation(override as JsonRpcProvider);
  }

  const urls = orderQuoteRpcUrls(chainIdNum, getOrderedRpcUrlsForQuote(chainId));
  if (urls.length === 0) {
    throw new Error(`No quote RPC URLs for chainId ${chainIdNum}`);
  }

  let lastError: unknown;
  for (const rpcUrl of urls) {
    try {
      const provider = getOrCreateCachedJsonRpcProvider(chainIdNum, rpcUrl);
      const result = await operation(provider);
      preferredQuoteRpcUrlByChainId.set(chainIdNum, rpcUrl);
      return result;
    } catch (error) {
      lastError = error;
      if (!isQuoteRpcRetryableError(error)) {
        throw error;
      }
      // Transport / timeout: destroy default + approval `:t{ms}` variants for this URL.
      destroyCachedProviderForUrl(chainIdNum, rpcUrl);
      getLogger().debug('[rpc] quote RPC attempt failed; trying next URL', {
        chainId: chainIdNum,
        rpcUrlHost: (() => {
          try {
            return new URL(rpcUrl).host;
          } catch {
            return 'invalid-url';
          }
        })(),
        error: getErrorMessage(error),
      });
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error(`All quote RPC URLs failed for chainId ${chainIdNum}: ${getErrorMessage(lastError)}`);
}

/**
 * After a hung / timed-out quote RPC, move sticky preference to the next URL in
 * {@link getOrderedRpcUrlsForQuote} (config order, not sticky-reordered) and destroy the failed Connection.
 * Skips keyless `publicnode.com` hosts (often pass eth_blockNumber then ECONNRESET under V4 eth_call).
 * Returns the next URL, or null when no further failover target exists.
 */
export function rotatePreferredQuoteRpcUrlAfterFailure(chainId: ChainId | number): string | null {
  const chainIdNum = Number(chainId);
  // Use config order (not sticky-first) so rotation cannot oscillate between two URLs.
  const urls = getOrderedRpcUrlsForQuote(chainId);
  if (urls.length < 2) {
    return null;
  }
  const current = preferredQuoteRpcUrlByChainId.get(chainIdNum) ?? urls[0]!;
  const startIdx = Math.max(0, urls.indexOf(current));
  destroyCachedProviderForUrl(chainIdNum, current);

  for (let i = startIdx + 1; i < urls.length; i++) {
    const next = urls[i]!;
    if (next === current) {
      continue;
    }
    if (next.toLowerCase().includes('publicnode.com')) {
      continue;
    }
    preferredQuoteRpcUrlByChainId.set(chainIdNum, next);
    return next;
  }
  preferredQuoteRpcUrlByChainId.delete(chainIdNum);
  return null;
}

/**
 * Probe quote RPC URLs (eth_blockNumber) and stick to the first that responds.
 * Call before AlphaRouter construction so SOR is not bound to a disabled primary endpoint.
 */
export async function ensureQuoteRpcProvider(
  chainId: ChainId | number,
  silent = true,
): Promise<JsonRpcProvider | null> {
  const chainIdNum = Number(chainId);
  try {
    return await withQuoteRpcFallback(chainId, async (provider) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const block = await Promise.race([
          provider.getBlockNumber(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error(`quote RPC probe timeout after ${QUOTE_RPC_PROBE_TIMEOUT_MS}ms`)),
              QUOTE_RPC_PROBE_TIMEOUT_MS,
            );
          }),
        ]);
        if (!Number.isFinite(block) || block <= 0) {
          throw new Error(`quote RPC probe returned invalid block ${String(block)}`);
        }
        return provider;
      } finally {
        if (timer) {
          clearTimeout(timer);
        }
      }
    });
  } catch (error) {
    if (!silent) {
      getLogger().warn(`[rpc] ensureQuoteRpcProvider failed for chainId ${chainIdNum}`, {
        error: getErrorMessage(error),
      });
    }
    return getRpcProviderByChainIdForQuote(chainId, silent);
  }
}
