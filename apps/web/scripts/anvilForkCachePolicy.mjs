/**
 * Production-aligned Anvil / Foundry fork-cache policy (shared by run-anvil-fork + refresh-pinned).
 *
 * Source of truth matches `packages/smart-order-router/scripts/run-integ-shards.mjs`:
 * - Cold `storage.json`: RUST_LOG = ANVIL_RUST_LOG || 'error' (ignore monorepo RUST_LOG=info)
 * - Warm: ANVIL_RUST_LOG || RUST_LOG || 'warn'
 * - Pin hysteresis: keep fork-block until tip−pin exceeds refresh-if-behind (default 4096)
 *
 * Foundry writes `~/.foundry/cache/rpc/<chain>/<block>/storage.json` only on clean process Drop.
 * `anvil --cache-path` (apps/web/cache) is persisted-states only — not the fork storage.json root.
 */
import { join } from 'node:path'

/** @typedef {'mainnet' | 'base'} AnvilForkChain */

/** Default tip−pin lag before rewriting pinned-blocks.local.json. */
export const DEFAULT_PINNED_REFRESH_IF_BEHIND = 4096

/** Default RUST_LOG for a warm Foundry fork cache (storage.json present). */
export const DEFAULT_ANVIL_RUST_LOG_WARM = 'warn'

/**
 * Default RUST_LOG for a cold Foundry fork cache (missing storage.json).
 * Hides the one-shot `foundry_fork_db::cache` NotFound WARN on first open.
 */
export const DEFAULT_ANVIL_RUST_LOG_COLD = 'error'

/** Default wait for Foundry Drop to flush storage.json (matches run-anvil-fork). */
export const DEFAULT_ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS = 20_000

/**
 * Resolve Anvil child `RUST_LOG` the same way as integ-shards.
 *
 * @param {{
 *   warm: boolean,
 *   anvilRustLog?: string | null,
 *   rustLog?: string | null,
 * }} options
 * @returns {string}
 */
export function resolveAnvilChildRustLog(options) {
  const anvil = trimEnv(options.anvilRustLog)
  if (options.warm) {
    return anvil || trimEnv(options.rustLog) || DEFAULT_ANVIL_RUST_LOG_WARM
  }
  // Cold: never inherit monorepo RUST_LOG=info from .env.defaults
  return anvil || DEFAULT_ANVIL_RUST_LOG_COLD
}

/**
 * @param {string | null | undefined} raw
 * @param {number} [fallback=DEFAULT_PINNED_REFRESH_IF_BEHIND]
 * @returns {number}
 */
export function parsePinnedRefreshIfBehind(raw, fallback = DEFAULT_PINNED_REFRESH_IF_BEHIND) {
  const n = Number.parseInt(String(raw ?? ''), 10)
  if (Number.isFinite(n) && n >= 1) {
    return n
  }
  return fallback
}

/**
 * Official Foundry fork RPC disk cache path for anvil directory layout.
 *
 * @param {string} homeDir
 * @param {AnvilForkChain} chain
 * @param {string | number} blockNum
 * @returns {string}
 */
export function resolveFoundryRpcStorageJsonPath(homeDir, chain, blockNum) {
  const block = String(blockNum ?? '').trim()
  return join(homeDir, '.foundry', 'cache', 'rpc', chain, block, 'storage.json')
}

/**
 * Whether `--pinned` should rewrite near-tip pins before start.
 *
 * Playwright / integ closed loop: keep the committed pin so `~/.foundry/.../storage.json`
 * can warm across restarts. Opt-in only via **process.env** (shell), never `.env.defaults=true`.
 * Non-Playwright local: default on (public RPC retention) unless file/env says false.
 *
 * @param {{
 *   playwrightE2e: boolean,
 *   processEnvValue?: string | null,
 *   fileEnvValue?: string | null,
 * }} options
 * @returns {boolean}
 */
export function shouldAutoRefreshPinnedLocal(options) {
  if (options.playwrightE2e) {
    const raw = options.processEnvValue
    if (raw == null || String(raw).trim() === '') {
      return false
    }
    return isEnvTruthy(raw)
  }
  const raw = options.processEnvValue ?? options.fileEnvValue
  if (raw == null || String(raw).trim() === '') {
    return true
  }
  return isEnvTruthy(raw)
}

/**
 * @param {string | null | undefined} raw
 * @returns {number}
 */
export function resolveAnvilShutdownFlushTimeoutMs(raw) {
  const parsed = Number.parseInt(String(raw ?? ''), 10)
  return Number.isFinite(parsed) && parsed >= 1000 ? parsed : DEFAULT_ANVIL_SHUTDOWN_FLUSH_TIMEOUT_MS
}

function isEnvTruthy(raw) {
  const s = String(raw).trim().toLowerCase()
  return s === '1' || s === 'true' || s === 'yes' || s === 'on'
}

function trimEnv(value) {
  if (value == null) {
    return ''
  }
  return String(value).trim()
}
