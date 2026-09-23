#!/usr/bin/env node
/**
 * Refresh gitignored `pinned-blocks.local.json` to a recent fork height that
 * public / non-archive RPCs still retain (avoids `historical state … not available`
 * / pruned errors when `pinned-blocks.json` snapshot is older than provider retention).
 *
 * Reuses production-aligned fork candidates + `probeRpcUrl` bootstrap checks
 * (same stack as `run-anvil-fork.mjs` / `probeRpcUrl.mjs`).
 *
 * Usage:
 *   yarn anvil:refresh-pinned-local
 *   yarn anvil:refresh-pinned-local --chains=mainnet
 *   yarn anvil:refresh-pinned-local --lag=64 --dry-run
 *
 * Env:
 *   ANVIL_PINNED_BLOCK_LAG — blocks behind tip for a *new* pin (default 64)
 *   ANVIL_PINNED_REFRESH_IF_BEHIND — only rewrite local pin when tip−pin exceeds this (default 4096);
 *     keeps Foundry `storage.json` cache hits stable across yarn dev restarts.
 *   ANVIL_PREFER_ENV_RPC_FOR_FORK — same as run-anvil-fork
 *   MAINNET_RPC_URL / ETH_RPC_URL / BASE_RPC_URL / ANVIL_FORK_URL* — fork candidates
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, isAbsolute, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  DEFAULT_PINNED_REFRESH_IF_BEHIND,
  parsePinnedRefreshIfBehind,
  resolveFoundryRpcStorageJsonPath,
} from './anvilForkCachePolicy.mjs'
import {
  expandAnvilForkUrlCandidatesForPinnedRefresh,
  resolveAnvilForkUrlCandidates,
} from './anvilForkUrlCandidates.mjs'
import { probeRpcUrl } from './probeRpcUrl.mjs'
import { getRepoRootDir } from './utils/repoPaths.mjs'

/** @typedef {'mainnet' | 'base'} AnvilPinnedMode */

const DEFAULT_LAG = 64
/** @deprecated use DEFAULT_PINNED_REFRESH_IF_BEHIND from anvilForkCachePolicy.mjs */
const DEFAULT_REFRESH_IF_BEHIND = DEFAULT_PINNED_REFRESH_IF_BEHIND
const CHAIN_META = {
  mainnet: { expectedChainIdHex: '0x1', key: 'mainnet' },
  base: { expectedChainIdHex: '0x2105', key: 'base' },
}

/**
 * Keep an existing pin when it is still near tip (production-aligned disk cache reuse).
 * Refresh when `tip - currentPin > refreshIfBehind` (or pin missing / invalid).
 *
 * @param {number} tip
 * @param {number | null | undefined} currentPin
 * @param {{ lag?: number, refreshIfBehind?: number }} [options]
 * @returns {boolean} true = keep existing pin (skip rewrite)
 */
export function shouldKeepExistingPinnedBlock(tip, currentPin, options = {}) {
  const lag = Math.max(1, Math.floor(options.lag ?? DEFAULT_LAG))
  const refreshIfBehind = Math.max(
    lag,
    Math.floor(options.refreshIfBehind ?? DEFAULT_REFRESH_IF_BEHIND),
  )
  if (!Number.isFinite(tip) || tip <= 0) {
    return false
  }
  const pin = Number(currentPin)
  if (!Number.isFinite(pin) || pin <= 0 || pin >= tip) {
    return false
  }
  const behind = tip - pin
  // Still retained-ish and within hysteresis window (reuse Foundry storage.json for same block).
  return behind <= refreshIfBehind
}

/**
 * yarn-dev / nodemon restart: tip often comes from a public Base host that answers
 * eth_blockNumber but does not retain historical state. If hysteresis still says keep
 * and Foundry already has `storage.json` for the pin, reuse it instead of failing
 * `--require-all-chains` after a 45s archive scan.
 *
 * @param {{
 *   tip: number
 *   currentPin: number | null | undefined
 *   lag?: number
 *   refreshIfBehind?: number
 *   storageJsonExists: boolean
 * }} options
 * @returns {boolean}
 */
export function shouldKeepPinViaFoundryDiskCache(options) {
  return (
    Boolean(options.storageJsonExists) &&
    shouldKeepExistingPinnedBlock(options.tip, options.currentPin, {
      lag: options.lag,
      refreshIfBehind: options.refreshIfBehind,
    })
  )
}

/**
 * Probe several fork URLs for the same historical pin (tip RPC first).
 * @param {string[]} rpcUrls
 * @param {{
 *   expectedChainIdHex: string
 *   blockNumberHex: string
 *   mode: AnvilPinnedMode
 *   timeoutMs?: number
 *   maxProbes?: number
 * }} options
 * @returns {Promise<string | null>} retaining RPC URL, or null
 */
export async function findRpcUrlRetainingPinnedBlock(rpcUrls, options) {
  const timeoutMs = options.timeoutMs ?? 8_000
  const maxProbes = Math.max(1, options.maxProbes ?? 8)
  for (const url of rpcUrls.filter(Boolean).slice(0, maxProbes)) {
    const ok = await probeRpcUrl(url, {
      expectedChainIdHex: options.expectedChainIdHex,
      timeoutMs,
      blockNumberHex: options.blockNumberHex,
      requireForkBootstrap: true,
      mode: options.mode,
    })
    if (ok) {
      return url
    }
  }
  return null
}

/**
 * Candidate pin heights: tip-lag first (finality), then closer to tip if retention fails.
 * @param {number} tip
 * @param {{ lag?: number }} [options]
 * @returns {number[]}
 */
export function computeNearRetainedPinCandidates(tip, options = {}) {
  const lag = Math.max(1, Math.floor(options.lag ?? DEFAULT_LAG))
  if (!Number.isFinite(tip) || tip <= 0) {
    return []
  }
  const out = []
  const push = (n) => {
    if (Number.isFinite(n) && n > 0 && n < tip) {
      out.push(Math.floor(n))
    }
  }
  // Prefer tip-lag (finality / public retention window), then walk closer to tip if probes fail.
  push(tip - lag)
  for (let d = Math.floor(lag / 2); d >= 4; d = Math.floor(d / 2)) {
    push(tip - d)
  }
  for (const d of [32, 16, 8, 4]) {
    push(tip - d)
  }
  // Keep insertion order (lag-first); only dedupe.
  return [...new Set(out)]
}

/**
 * @param {string} rpcUrl
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<number | null>}
 */
export async function fetchEthBlockNumber(rpcUrl, options = {}) {
  const timeoutMs = options.timeoutMs ?? 8_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
      signal: controller.signal,
    })
    if (!res.ok) {
      return null
    }
    const body = await res.json()
    const hex = body?.result
    if (typeof hex !== 'string' || !hex.startsWith('0x')) {
      return null
    }
    const n = Number.parseInt(hex, 16)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * @param {string[]} rpcUrls
 * @param {{
 *   expectedChainIdHex: string
 *   lag?: number
 *   timeoutMs?: number
 *   maxRpcProbes?: number
 *   mode?: AnvilPinnedMode
 *   deadlineMs?: number
 * }} options
 * @returns {Promise<{ tip: number, block: number, rpcUrl: string } | null>}
 */
export async function resolveNearRetainedForkBlock(rpcUrls, options) {
  const {
    expectedChainIdHex,
    lag = DEFAULT_LAG,
    timeoutMs = 8_000,
    maxRpcProbes = 12,
    mode = 'mainnet',
    deadlineMs = 45_000,
  } = options
  const urls = rpcUrls.filter(Boolean).slice(0, Math.max(1, maxRpcProbes))
  const deadline = Date.now() + Math.max(timeoutMs, deadlineMs)

  let tip = null
  let tipRpc = null
  for (const url of urls) {
    if (Date.now() >= deadline) {
      break
    }
    const n = await fetchEthBlockNumber(url, {
      timeoutMs: Math.min(timeoutMs, Math.max(500, deadline - Date.now())),
    })
    if (n != null) {
      tip = n
      tipRpc = url
      break
    }
  }
  if (tip == null || tipRpc == null) {
    return null
  }

  // Prefer the tip-providing RPC first — avoids N×M scans when the first archive URL works.
  const urlsOrdered = [tipRpc, ...urls.filter((url) => url !== tipRpc)]
  const candidates = computeNearRetainedPinCandidates(tip, { lag })
  for (const block of candidates) {
    if (Date.now() >= deadline) {
      console.warn(
        `[refresh-pinned] ${mode}: resolveNearRetainedForkBlock deadline (${deadlineMs}ms) — stopping archive scan`,
      )
      break
    }
    const blockNumberHex = `0x${block.toString(16)}`
    for (const url of urlsOrdered) {
      if (Date.now() >= deadline) {
        break
      }
      const ok = await probeRpcUrl(url, {
        expectedChainIdHex,
        timeoutMs: Math.min(timeoutMs, Math.max(500, deadline - Date.now())),
        blockNumberHex,
        requireForkBootstrap: true,
        mode,
      })
      if (ok) {
        return { tip, block, rpcUrl: url }
      }
    }
  }
  return null
}

/**
 * @param {unknown} existing
 * @param {Partial<Record<AnvilPinnedMode, { forkBlockNumber: string, note?: string }>>} updates
 * @param {string} [comment]
 */
export function mergePinnedBlocksLocalDocument(existing, updates, comment) {
  const base =
    existing && typeof existing === 'object' && !Array.isArray(existing)
      ? { ...existing }
      : {}
  const out = {
    ...base,
    $schema: './pinned-blocks.schema.json',
    _comment:
      comment ??
      'Auto-generated by apps/web/scripts/refreshPinnedBlocksLocal.mjs (gitignored). Prefer over pinned-blocks.json for local Anvil --pinned.',
  }
  for (const [key, entry] of Object.entries(updates)) {
    if (!entry) continue
    out[key] = {
      ...(typeof base[key] === 'object' && base[key] != null ? base[key] : {}),
      ...entry,
    }
  }
  return out
}

function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf-8')
  const out = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

function loadMergedEnv(repoRoot) {
  return {
    ...parseDotEnvFile(join(repoRoot, '.env.defaults')),
    ...parseDotEnvFile(join(repoRoot, '.env')),
    ...parseDotEnvFile(join(repoRoot, '.env.local')),
    ...Object.fromEntries(
      Object.entries(process.env).filter(([, v]) => v != null && String(v).trim() !== '')
    ),
  }
}

function envTruthy(env, ...keys) {
  for (const k of keys) {
    const v = env[k]
    if (v == null || String(v).trim() === '') continue
    const s = String(v).trim().toLowerCase()
    if (s === '1' || s === 'true' || s === 'yes' || s === 'on') return true
    if (s === '0' || s === 'false' || s === 'no' || s === 'off') return false
  }
  return false
}

function buildQuickNodeUrl(env, mode) {
  const name = env.REACT_APP_QUICKNODE_ENDPOINT_NAME || env.QUICKNODE_ENDPOINT_NAME
  const token = env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN || env.QUICKNODE_ENDPOINT_TOKEN
  if (!name || !token) return null
  return mode === 'base'
    ? `https://${name}.base-mainnet.quiknode.pro/${token}`
    : `https://${name}.quiknode.pro/${token}`
}

function redactUrl(url) {
  try {
    // probeRpcUrl may not export redact — keep local safe redact
    return String(url).replace(/\/([a-fA-F0-9]{8})[a-fA-F0-9]{8,}/g, '/$1…')
  } catch {
    return '[rpc]'
  }
}

function parseCli(argv) {
  /** @type {AnvilPinnedMode[]} */
  let chains = ['mainnet', 'base']
  let lag = Number.parseInt(process.env.ANVIL_PINNED_BLOCK_LAG || String(DEFAULT_LAG), 10)
  if (!Number.isFinite(lag) || lag < 1) lag = DEFAULT_LAG
  let refreshIfBehind = parsePinnedRefreshIfBehind(
    process.env.ANVIL_PINNED_REFRESH_IF_BEHIND,
  )
  let dryRun = false
  let force = false
  let requireAllChains = false
  let resolveDeadlineMs = 45_000
  let outPath = null
  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true
    else if (arg === '--force') force = true
    else if (arg === '--require-all-chains') requireAllChains = true
    else if (arg.startsWith('--lag=')) {
      const n = Number.parseInt(arg.slice('--lag='.length), 10)
      if (Number.isFinite(n) && n >= 1) lag = n
    } else if (arg.startsWith('--refresh-if-behind=')) {
      const n = Number.parseInt(arg.slice('--refresh-if-behind='.length), 10)
      if (Number.isFinite(n) && n >= 1) refreshIfBehind = n
    } else if (arg.startsWith('--deadline-ms=')) {
      const n = Number.parseInt(arg.slice('--deadline-ms='.length), 10)
      if (Number.isFinite(n) && n >= 1_000) resolveDeadlineMs = n
    } else if (arg.startsWith('--chains=')) {
      const parts = arg
        .slice('--chains='.length)
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => s === 'mainnet' || s === 'base')
      if (parts.length) chains = /** @type {AnvilPinnedMode[]} */ (parts)
    } else if (arg.startsWith('--out=')) {
      outPath = arg.slice('--out='.length).trim()
    }
  }
  return { chains, lag, refreshIfBehind, dryRun, force, outPath, requireAllChains, resolveDeadlineMs }
}

/**
 * @param {{
 *   repoRoot?: string,
 *   chains?: AnvilPinnedMode[],
 *   lag?: number,
 *   refreshIfBehind?: number,
 *   force?: boolean,
 *   dryRun?: boolean,
 *   outPath?: string | null,
 *   requireAllChains?: boolean,
 *   resolveDeadlineMs?: number,
 * }} [options]
 */
export async function refreshPinnedBlocksLocal(options = {}) {
  const repoRoot = options.repoRoot ?? getRepoRootDir()
  const chains = options.chains ?? ['mainnet', 'base']
  const lag = options.lag ?? DEFAULT_LAG
  const force = options.force === true
  const dryRun = options.dryRun === true
  const requireAllChains = options.requireAllChains === true
  const resolveDeadlineMs = options.resolveDeadlineMs ?? 45_000
  const fixtureDir = join(repoRoot, 'apps', 'web', 'src', 'test-fixtures', 'chain')
  const canonicalPath = join(fixtureDir, 'pinned-blocks.json')
  const localPath = options.outPath
    ? isAbsolute(options.outPath)
      ? options.outPath
      : resolve(process.cwd(), options.outPath)
    : join(fixtureDir, 'pinned-blocks.local.json')

  const env = loadMergedEnv(repoRoot)
  const refreshIfBehind = parsePinnedRefreshIfBehind(
    options.refreshIfBehind ?? env.ANVIL_PINNED_REFRESH_IF_BEHIND,
  )
  // Match run-anvil-fork / .env.defaults: prefer env archive RPC when unset.
  const preferEnvRpc =
    env.ANVIL_PREFER_ENV_RPC_FOR_FORK == null || String(env.ANVIL_PREFER_ENV_RPC_FOR_FORK).trim() === ''
      ? true
      : envTruthy(env, 'ANVIL_PREFER_ENV_RPC_FOR_FORK')

  let existing = {}
  if (existsSync(localPath)) {
    try {
      existing = JSON.parse(readFileSync(localPath, 'utf-8'))
    } catch {
      existing = {}
    }
  } else if (existsSync(canonicalPath)) {
    try {
      existing = JSON.parse(readFileSync(canonicalPath, 'utf-8'))
    } catch {
      existing = {}
    }
  }

  /** @type {Partial<Record<AnvilPinnedMode, { forkBlockNumber: string, note: string }>>} */
  const updates = {}
  const errors = []
  let keptCount = 0

  for (const mode of chains) {
    const meta = CHAIN_META[mode]
    const primaryRpcUrls = resolveAnvilForkUrlCandidates({
      mode,
      env,
      preferEnvRpc,
      quickNodeUrl: buildQuickNodeUrl(env, mode),
      playwrightE2e: false,
      repoRoot,
    })
    // Explicit ANVIL_FORK_URL collapses spawn candidates to 1 URL; pin refresh still needs
    // public archive fallbacks when that host prunes the current pin or rate-limits.
    const rpcUrls = expandAnvilForkUrlCandidatesForPinnedRefresh(mode, primaryRpcUrls, { repoRoot })
    const currentPinRaw = existing?.[mode]?.forkBlockNumber
    const currentPin = Number.parseInt(String(currentPinRaw ?? ''), 10)

    console.log(
      `[refresh-pinned] ${mode}: probing ${rpcUrls.length} fork URL candidates (primary=${primaryRpcUrls.length}, lag=${lag}, refreshIfBehind=${refreshIfBehind})…`,
    )

    // Fast path: tip probe only — keep pin when still within hysteresis (Foundry storage.json reuse).
    let tipForKeep = null
    let tipRpcForKeep = null
    if (!force && Number.isFinite(currentPin) && currentPin > 0) {
      for (const url of rpcUrls.slice(0, 8)) {
        const n = await fetchEthBlockNumber(url, { timeoutMs: 8_000 })
        if (n != null) {
          tipForKeep = n
          tipRpcForKeep = url
          break
        }
      }
      if (tipForKeep != null) {
        const behind = tipForKeep - currentPin
        if (shouldKeepExistingPinnedBlock(tipForKeep, currentPin, { lag, refreshIfBehind })) {
          const blockNumberHex = `0x${currentPin.toString(16)}`
          // Tip RPC may be a public host that answers eth_blockNumber but prunes historical
          // state — probe other fork candidates before abandoning the pin.
          const urlsForPin = tipRpcForKeep
            ? [tipRpcForKeep, ...rpcUrls.filter((url) => url !== tipRpcForKeep)]
            : rpcUrls
          const retainedBy = await findRpcUrlRetainingPinnedBlock(urlsForPin, {
            expectedChainIdHex: meta.expectedChainIdHex,
            blockNumberHex,
            mode,
            timeoutMs: 8_000,
            maxProbes: 8,
          })
          const storageJson = resolveFoundryRpcStorageJsonPath(homedir(), mode, currentPin)
          const hasFoundryStorage = existsSync(storageJson)
          // Warm Foundry cache: keep pin (hysteresis already matched).
          if (hasFoundryStorage) {
            keptCount += 1
            console.log(
              retainedBy
                ? `[refresh-pinned] ${mode}: keep pin ${currentPin} (tip-${behind}=${behind} ≤ refreshIfBehind=${refreshIfBehind}; Foundry disk cache reusable)`
                : `[refresh-pinned] ${mode}: keep pin ${currentPin} via Foundry storage.json (tip RPC pruned historical state; tip-${behind}=${behind} ≤ refreshIfBehind=${refreshIfBehind})`,
            )
            continue
          }
          // No storage.json: do not keep a cold pin that may flake under Anvil lazy fill —
          // resolve a fresh tip-lag pin (public fallbacks appended for explicit ANVIL_FORK_URL).
          if (retainedBy) {
            console.log(
              `[refresh-pinned] ${mode}: pin ${currentPin} still on RPC but Foundry storage.json missing — resolving fresh near-tip pin…`,
            )
          } else {
            console.log(
              `[refresh-pinned] ${mode}: existing pin ${currentPin} no longer retained — resolving new near-tip pin…`,
            )
          }
        } else {
          console.log(
            `[refresh-pinned] ${mode}: pin ${currentPin} behind tip by ${behind} > refreshIfBehind=${refreshIfBehind} — resolving new near-tip pin…`,
          )
        }
      }
    }

    const resolved = await resolveNearRetainedForkBlock(rpcUrls, {
      expectedChainIdHex: meta.expectedChainIdHex,
      lag,
      mode,
      deadlineMs: resolveDeadlineMs,
    })
    if (!resolved) {
      const storageJson =
        Number.isFinite(currentPin) && currentPin > 0
          ? resolveFoundryRpcStorageJsonPath(homedir(), mode, currentPin)
          : null
      if (
        tipForKeep != null &&
        shouldKeepPinViaFoundryDiskCache({
          tip: tipForKeep,
          currentPin,
          lag,
          refreshIfBehind,
          storageJsonExists: Boolean(storageJson && existsSync(storageJson)),
        })
      ) {
        keptCount += 1
        console.warn(
          `[refresh-pinned] ${mode}: near-tip resolve failed — keeping pin ${currentPin} via Foundry storage.json (hysteresis + local cache)`,
        )
        continue
      }
      errors.push(mode)
      console.warn(`[refresh-pinned] ${mode}: failed to resolve a retained near-tip block`)
      continue
    }
    // Avoid rewriting identical pin (no-op for cache + JSON churn).
    if (!force && currentPin === resolved.block) {
      keptCount += 1
      console.log(`[refresh-pinned] ${mode}: pin ${resolved.block} unchanged`)
      continue
    }
    const note = `auto tip-${resolved.tip - resolved.block} (tip=${resolved.tip}) via ${redactUrl(resolved.rpcUrl)} @ ${new Date().toISOString()}`
    updates[mode] = {
      forkBlockNumber: String(resolved.block),
      note,
    }
    console.log(`[refresh-pinned] ${mode}: pin ${resolved.block} (${note})`)
  }

  if (requireAllChains && errors.length > 0) {
    throw new Error(
      `Could not refresh required chain(s): ${errors.join(', ')}. Check RPC / ANVIL_FORK_URL / chain-native archive probes.`,
    )
  }

  if (Object.keys(updates).length === 0) {
    if (keptCount > 0 && errors.length === 0) {
      console.log(`[refresh-pinned] no write — kept ${keptCount} pin(s) for Foundry storage.json reuse`)
      console.log('[refresh-pinned] next: yarn anvil:mainnet:pinned / yarn anvil:base:pinned (or restart backend yarn dev)')
      return { path: localPath, updates: {}, kept: keptCount }
    }
    throw new Error(
      `Could not refresh any chain (${errors.join(', ') || 'none'}). Check RPC / ANVIL_FORK_URL.`,
    )
  }

  // Re-read before write so concurrent mainnet/base CLI refreshes merge instead of clobbering.
  let diskExisting = existing
  if (existsSync(localPath)) {
    try {
      diskExisting = JSON.parse(readFileSync(localPath, 'utf-8'))
    } catch {
      diskExisting = existing
    }
  }
  const doc = mergePinnedBlocksLocalDocument(diskExisting, updates)
  const text = `${JSON.stringify(doc, null, 2)}\n`
  if (dryRun) {
    console.log('[refresh-pinned] dry-run — would write:', localPath)
    console.log(text)
    return { path: localPath, updates, dryRun: true, kept: keptCount }
  }

  mkdirSync(dirname(localPath), { recursive: true })
  writeFileSync(localPath, text, 'utf-8')
  console.log('[refresh-pinned] wrote', localPath)
  console.log('[refresh-pinned] next: yarn anvil:mainnet:pinned / yarn anvil:base:pinned (or restart backend yarn dev)')
  return { path: localPath, updates, kept: keptCount }
}

const isMain =
  process.argv[1] &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isMain) {
  const cli = parseCli(process.argv.slice(2))
  refreshPinnedBlocksLocal({
    ...cli,
    refreshIfBehind: cli.refreshIfBehind,
    force: cli.force,
    requireAllChains: cli.requireAllChains,
    resolveDeadlineMs: cli.resolveDeadlineMs,
  }).catch((err) => {
    console.error('[refresh-pinned]', err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
