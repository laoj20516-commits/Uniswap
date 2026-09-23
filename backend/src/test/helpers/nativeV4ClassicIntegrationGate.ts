/**
 * Native V4 classic GET /api/quote integration gate for Jest.
 * Injects mainnet V4 Quoter when unset. Forces remote-first RPC for live mainnet integration
 * (`.env.defaults` may set REACT_APP_LOCAL_ANVIL_FORK=true while Anvil is not running).
 *
 * Default `yarn test` runs these suites in run-backend-tests.mjs chunk 3 (runInBand, 180s).
 */
import { getV4QuoterAddress } from '../../services/quoteService.addresses.js'
import {
  clearRpcProviderOverrideMap,
  destroyAllRpcProviders,
  destroyCachedProviderForUrl,
  getOrCreateCachedJsonRpcProvider,
  getRpcUrl,
  hasRpcUrl,
} from '../../utils/rpc.js'
import {
  getOrderedRpcUrls,
  getQuicknodeEndpointUrl,
} from '../../utils/rpcConfig.js'
import { MAINNET_CHAIN_ID } from '../../constants/chainAddresses.js'
import {
  ensureLocalDataTierEnvApplied,
  resetLocalDataTierEnvForTests,
} from '../../config/applyLocalDataTier.js'

/** Mainnet V4Quoter — aligned with sdk-core / smart-order-router integ shards. */
export const MAINNET_V4_QUOTER_FOR_TESTS = '0x52f0e24d1c21c8a0cb1e5a5dd6198556bd9e1203'

const nativeV4EnvSnapshot: Record<string, string | undefined> = {}

/** Live mainnet URL selected by {@link pinLiveMainnetRpcForNativeV4Integration}; sticky across beforeEach. */
let pinnedLiveMainnetRpcUrl: string | null = null

function snapshotEnvKey(key: string): void {
  if (!(key in nativeV4EnvSnapshot)) {
    nativeV4EnvSnapshot[key] = process.env[key]
  }
}

/** Disable Anvil-first RPC so AlphaRouter hits live mainnet during integration tests. */
function disableLocalForkRpcForMainnetIntegration(): void {
  for (const key of [
    'REACT_APP_LOCAL_ANVIL_FORK',
    'REACT_APP_LOCAL_ANVIL_RPC_1',
    'RPC_LOCAL_NODE_URL',
    'RPC_LOCAL_NODE_EXCLUSIVE',
  ] as const) {
    snapshotEnvKey(key)
    delete process.env[key]
  }
}

/**
 * Dedicated mainnet RPC hosts (Alchemy / Chainstack / QuickNode / Infura).
 */
export function isDedicatedMainnetRpcUrl(url: string): boolean {
  const u = url.trim().toLowerCase()
  if (!u) {
    return false
  }
  return (
    u.includes('alchemy.com') ||
    u.includes('chainstack.com') ||
    u.includes('quiknode.pro') ||
    u.includes('infura.io')
  )
}

/**
 * Keyless public endpoints that are acceptable for native V4 integration when dedicated
 * RPCs are unavailable (403/401/EPROTO). Explicitly excludes `publicnode.com` — it often
 * passes eth_blockNumber then ECONNRESET under AlphaRouter V4 eth_call load.
 * Aligns with {@link FALLBACK_RPC_URLS_EXTRA}[1] (blastapi) plus additional keyless
 * public endpoints (1rpc / mevblocker / flashbots) used when dedicated RPCs fail.
 */
export function isAllowlistedPublicMainnetRpcUrl(url: string): boolean {
  const u = url.trim().toLowerCase()
  if (!u || u.includes('publicnode.com')) {
    return false
  }
  return (
    u.includes('flashbots.net') ||
    u.includes('blastapi.io') ||
    u.includes('1rpc.io') ||
    u.includes('mevblocker.io')
  )
}

/** Dedicated or allowlisted public — safe to pin for native V4 classic integration. */
export function isAcceptableNativeV4IntegrationRpcUrl(url: string): boolean {
  return isDedicatedMainnetRpcUrl(url) || isAllowlistedPublicMainnetRpcUrl(url)
}

const NATIVE_V4_PUBLIC_RPC_ALLOWLIST: readonly string[] = [
  'https://rpc.flashbots.net',
  'https://eth-mainnet.public.blastapi.io',
  'https://1rpc.io/eth',
  'https://rpc.mevblocker.io',
]

/**
 * Mainnet RPC candidates for native V4 integration (best-first):
 * 1) dedicated env / QuickNode
 * 2) allowlisted public (never publicnode)
 */
function getStableMainnetRpcCandidatesForIntegration(): string[] {
  const candidates: string[] = []
  const add = (url: string | null | undefined) => {
    const u = url?.trim()
    if (u && isAcceptableNativeV4IntegrationRpcUrl(u) && !candidates.includes(u)) {
      candidates.push(u)
    }
  }
  add(process.env.REACT_APP_ALCHEMY_ETHEREUM_RPC)
  add(process.env.ALCHEMY_API_KEY
    ? `https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY.trim()}`
    : undefined)
  add(process.env.CHAINSTACK_ETHEREUM_RPC_URL)
  add(process.env.MAINNET_RPC_URL)
  add(process.env.RPC_URL_1)
  add(process.env.ETH_RPC_URL)
  add(getQuicknodeEndpointUrl(MAINNET_CHAIN_ID))
  for (const url of getOrderedRpcUrls(MAINNET_CHAIN_ID)) {
    add(url)
  }
  for (const url of NATIVE_V4_PUBLIC_RPC_ALLOWLIST) {
    add(url)
  }
  // Dedicated first, then allowlisted public (stable sort within tiers).
  return [
    ...candidates.filter(isDedicatedMainnetRpcUrl),
    ...candidates.filter((u) => !isDedicatedMainnetRpcUrl(u)),
  ]
}

/**
 * Prefer dedicated mainnet RPC for integration (Alchemy / Chainstack before QuickNode / public fallbacks).
 * Once {@link pinLiveMainnetRpcForNativeV4Integration} succeeds, keep that URL sticky — do not reset to
 * candidates[0] on every beforeEach (that undoes the live probe and causes 500 after rate-limited primaries).
 */
function preferStableMainnetRpcForIntegration(): void {
  const stickyRaw = pinnedLiveMainnetRpcUrl?.trim()
  // Drop previously pinned publicnode (or other non-acceptable hosts).
  if (stickyRaw && !isAcceptableNativeV4IntegrationRpcUrl(stickyRaw)) {
    pinnedLiveMainnetRpcUrl = null
  }
  const sticky = pinnedLiveMainnetRpcUrl?.trim()
  const primary = sticky || getStableMainnetRpcCandidatesForIntegration()[0]
  if (!primary) {
    return
  }
  for (const key of ['RPC_URL_1', 'MAINNET_RPC_URL', 'ETH_RPC_URL', 'JSON_RPC_PROVIDER'] as const) {
    snapshotEnvKey(key)
    process.env[key] = primary
  }
}

async function probeRpcUrl(url: string, timeoutMs: number): Promise<{ ok: boolean; error?: string }> {
  // Production transport: shared cache + dedicated agent (same as AlphaRouter / approval).
  const provider = getOrCreateCachedJsonRpcProvider(MAINNET_CHAIN_ID, url)
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const blockPromise = provider.getBlockNumber()
    const block = await Promise.race([
      blockPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('probe timeout')), timeoutMs)
      }),
    ])
    if (Number.isFinite(block) && block > 0) {
      return { ok: true }
    }
    return { ok: false, error: `non-positive blockNumber=${String(block)}` }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    if (timer) {
      clearTimeout(timer)
    }
  }
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms)
    // Do not keep the event loop alive solely for probe backoff.
    if (typeof t === 'object' && t !== null && 'unref' in t && typeof t.unref === 'function') {
      t.unref()
    }
  })
}

/** Production-path quote stack: SOR first; on fallback allow on-chain V4 Quoter (not USE_LOCAL_ONLY pools-only). */
function enableLiveMainnetQuoteStackForIntegration(): void {
  snapshotEnvKey('LOCAL_DATA_TIER')
  resetLocalDataTierEnvForTests()
  process.env.LOCAL_DATA_TIER = 'C'

  for (const [key, value] of [
    ['UNIFIED_ROUTING_QUOTE_PROVIDER', 'alpha-router'],
    ['QUOTE_FORCE_ALPHA_ROUTER', 'true'],
    ['USE_LOCAL_ONLY', 'false'],
    ['QUOTE_USE_SUBGRAPH_FIRST', 'true'],
    ['BACKEND_ROUTE_CACHE_PROVIDER', 'none'],
  ] as const) {
    snapshotEnvKey(key)
    process.env[key] = value
  }
  // Apply tier C before quoteService reads isLocalDataOnlyMode(); tier A would re-enable USE_LOCAL_ONLY.
  ensureLocalDataTierEnvApplied()
}

export function ensureNativeV4ClassicIntegrationTestEnv(): void {
  disableLocalForkRpcForMainnetIntegration()
  preferStableMainnetRpcForIntegration()
  enableLiveMainnetQuoteStackForIntegration()

  if (!process.env.V4_1_QUOTER?.trim()) {
    process.env.V4_1_QUOTER = MAINNET_V4_QUOTER_FOR_TESTS
  }
  if (!process.env.V4_QUOTER?.trim()) {
    process.env.V4_QUOTER = MAINNET_V4_QUOTER_FOR_TESTS
  }
  // V4-only mainnet SOR routinely exceeds the default 30s when subgraph + RPC are cold.
  // Force a full SOR budget: suite/global env may leak a short ALPHA_ROUTER_TIMEOUT_MS from other tests.
  process.env.ALPHA_ROUTER_TIMEOUT_MS = '35000'
  // Clear inject-only overrides; do **not** destroyAllRpcProviders — beforeEach must keep the pinned
  // live Connection (destroyAll here caused reconnect churn + MaxListeners / open handles).
  clearRpcProviderOverrideMap()
}

/** Human-readable reasons when native V4 classic integration cannot run (empty = ready). */
export function getNativeV4ClassicIntegrationBlockers(): string[] {
  ensureNativeV4ClassicIntegrationTestEnv()
  const blockers: string[] = []

  if (!hasRpcUrl(1)) {
    blockers.push(
      'mainnet RPC not configured (set RPC_URL_1, MAINNET_RPC_URL, or QUICKNODE_ENDPOINT_* in .env.defaults)',
    )
  }

  const firstUrl = getOrderedRpcUrls(1)[0] ?? ''
  if (
    firstUrl.includes('127.0.0.1:8545') ||
    firstUrl.includes('localhost:8545')
  ) {
    blockers.push(
      `first mainnet RPC is local Anvil (${firstUrl}) — start Anvil fork or unset REACT_APP_LOCAL_ANVIL_FORK for live mainnet integration`,
    )
  }

  if (!getV4QuoterAddress(1)) {
    blockers.push('V4 Quoter not resolved (set V4_1_QUOTER or V4_QUOTER)')
  }

  return blockers
}

/** True when chunk 4 / `test:native-v4-classic-integration` explicitly opts in. */
export function isNativeV4ClassicIntegrationRequested(): boolean {
  const flag = process.env.BACKEND_NATIVE_V4_CLASSIC_INTEGRATION?.trim()
  return flag === '1' || flag === 'true'
}

/** True when mainnet RPC URL + V4 Quoter resolve after test env bootstrap. */
export function shouldRunNativeV4ClassicIntegrationTests(): boolean {
  return getNativeV4ClassicIntegrationBlockers().length === 0
}

/** Fail-fast message for module load when preflight fails. */
export function formatNativeV4ClassicIntegrationPreflightError(): string {
  const blockers = getNativeV4ClassicIntegrationBlockers()
  return [
    'Native V4 classic integration preflight failed (production path: live mainnet RPC + V4 Quoter).',
    ...blockers.map((b) => `  - ${b}`),
    'Fix RPC/Quoter env, or run only unit tests via `yarn workspace backend test:unit`.',
    'Dedicated re-run: `yarn workspace backend test:native-v4-classic-integration`.',
  ].join('\n')
}

/** First mainnet RPC URL after test bootstrap (for preflight assertions). */
export function getMainnetRpcUrlForNativeV4Tests(): string | null {
  ensureNativeV4ClassicIntegrationTestEnv()
  return getRpcUrl(1)
}

/** Live probe: ethers getBlockNumber on stable mainnet RPC candidates (matches AlphaRouter transport). */
export async function probeMainnetRpcForNativeV4Integration(timeoutMs = 15_000): Promise<boolean> {
  ensureNativeV4ClassicIntegrationTestEnv()
  for (const url of getStableMainnetRpcCandidatesForIntegration()) {
    const result = await probeRpcUrl(url, timeoutMs)
    if (result.ok) {
      return true
    }
    // Failed candidate: drop Connection so the next URL does not inherit a poisoned keep-alive pool.
    destroyCachedProviderForUrl(MAINNET_CHAIN_ID, url)
  }
  return false
}

/** First ordered mainnet RPC URL that responds to eth_blockNumber (for diagnostics). */
export async function resolveLiveMainnetRpcUrlForNativeV4Integration(
  timeoutMs = 15_000,
): Promise<string | null> {
  ensureNativeV4ClassicIntegrationTestEnv()
  for (const url of getStableMainnetRpcCandidatesForIntegration()) {
    const result = await probeRpcUrl(url, timeoutMs)
    if (result.ok) {
      return url
    }
    destroyCachedProviderForUrl(MAINNET_CHAIN_ID, url)
  }
  return null
}

/**
 * Pick the first candidate that responds via ethers; pin RPC_URL_1 / MAINNET_RPC_URL for the test run.
 * Retries full candidate list a few times — after a long parallel suite, paid RPCs often 429 briefly.
 */
export async function pinLiveMainnetRpcForNativeV4Integration(timeoutMs = 15_000): Promise<boolean> {
  ensureNativeV4ClassicIntegrationTestEnv()
  const candidates = getStableMainnetRpcCandidatesForIntegration()
  if (candidates.length === 0) {
    return false
  }

  const maxRounds = 3
  const failures: string[] = []
  for (let round = 0; round < maxRounds; round++) {
    failures.length = 0
    for (const url of candidates) {
      const result = await probeRpcUrl(url, timeoutMs)
      if (!result.ok) {
        failures.push(`${redactRpcUrlForLog(url)}: ${result.error ?? 'unknown'}`)
        destroyCachedProviderForUrl(MAINNET_CHAIN_ID, url)
        continue
      }
      for (const key of ['RPC_URL_1', 'MAINNET_RPC_URL', 'ETH_RPC_URL', 'JSON_RPC_PROVIDER'] as const) {
        snapshotEnvKey(key)
        process.env[key] = url
      }
      pinnedLiveMainnetRpcUrl = url
      clearRpcProviderOverrideMap()
      // Ensure AlphaRouter / quote share one live Connection for the pinned URL.
      getOrCreateCachedJsonRpcProvider(MAINNET_CHAIN_ID, url)
      return true
    }
    if (round < maxRounds - 1) {
      // Production-realistic backoff after rate-limit / transient TLS failures (not a test-only sleep).
      await sleepMs(1_000 * (round + 1))
    }
  }
  // eslint-disable-next-line no-console -- integration preflight diagnostics
  console.warn(
    `[nativeV4 integration] All acceptable mainnet RPC probes failed after ${maxRounds} rounds` +
      ` (ethereum.publicnode.com is excluded — flakes under V4 eth_call with ECONNRESET):\n` +
      (failures.length > 0
        ? failures.map((f) => `  - ${f}`).join('\n')
        : '  - no Alchemy/Chainstack/QuickNode/Infura or allowlisted public RPC configured'),
  )
  return false
}

function redactRpcUrlForLog(url: string): string {
  try {
    const u = new URL(url)
    if (u.pathname.length > 8) {
      u.pathname = `${u.pathname.slice(0, 8)}…`
    }
    u.search = ''
    u.hash = ''
    return u.toString()
  } catch {
    return '(invalid-url)'
  }
}

/** Whether integration first hop is a dedicated RPC (not public Ankr/publicnode fallback). */
export function isNativeV4IntegrationUsingDedicatedMainnetRpc(): boolean {
  ensureNativeV4ClassicIntegrationTestEnv()
  const first = getOrderedRpcUrls(MAINNET_CHAIN_ID)[0] ?? ''
  return isDedicatedMainnetRpcUrl(first)
}

/**
 * After pin: match production `warmupTradingApiOnStartup` / `warmupAlphaRouterOnStartup`
 * so the first V4 quote is not a cold SOR+subgraph start inside ALPHA_ROUTER_TIMEOUT_MS.
 */
export async function warmNativeV4ClassicIntegrationStack(): Promise<void> {
  ensureNativeV4ClassicIntegrationTestEnv()
  const { warmupAlphaRouterOnStartup } = await import(
    '../../services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
  )
  await warmupAlphaRouterOnStartup([MAINNET_CHAIN_ID])
  try {
    const { warmupGraphPoolCache } = await import('../../services/quoteService.multihop.js')
    await warmupGraphPoolCache([MAINNET_CHAIN_ID])
  } catch {
    // graphPool warmup is best-effort; SOR can still fetch pools on the quote path.
  }
}
export function restoreNativeV4ClassicIntegrationTestEnv(): void {
  pinnedLiveMainnetRpcUrl = null
  for (const [key, value] of Object.entries(nativeV4EnvSnapshot)) {
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }
  // Drop cached providers only. Do **not** destroyHttpKeepAliveAgents here — nuking globalAgent in
  // afterAll breaks the next native-V4 suite in the same Jest process (probe may pass, quote 500).
  destroyAllRpcProviders()
}
