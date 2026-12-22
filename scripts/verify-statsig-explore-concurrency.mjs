#!/usr/bin/env node
/**
 * Smoke-check: while ConnectRPC ExploreStats (ALL_NETWORKS) runs on the same Node process,
 * POST /v1/statsig-proxy/initialize should still complete quickly (server-side latency).
 *
 * Usage (backend on 4000, e.g. `yarn dev`):
 *   yarn verify:dev-statsig-explore
 *   VERIFY_BACKEND_URL=http://127.0.0.1:4000 node scripts/verify-statsig-explore-concurrency.mjs
 *
 * Explore can take **minutes**; the script prints progress so the terminal does not look hung:
 *   VERIFY_SKIP_EXPLORE=1   — only 8× Statsig initialize (no Explore), finishes in seconds.
 *
 * Optional:
 *   VERIFY_STATSIG_SLOW_MS=25000 — fail if any parallel init exceeds this (default 25000).
 *   VERIFY_EXPLORE_TIMEOUT_MS=900000 — abort Explore fetch after this ms (default 15 min); parallel Statsig
 *     results are still printed; exit 1 if Explore aborted and you did not set VERIFY_SKIP_EXPLORE.
 */

const BASE = (process.env.VERIFY_BACKEND_URL || 'http://127.0.0.1:4000').replace(/\/$/, '')
const SLOW_MS = Number.parseInt(process.env.VERIFY_STATSIG_SLOW_MS || '25000', 10)
const SKIP_EXPLORE =
  process.env.VERIFY_SKIP_EXPLORE === '1' || process.env.VERIFY_SKIP_EXPLORE === 'true'
const EXPLORE_TIMEOUT_MS = Number.parseInt(process.env.VERIFY_EXPLORE_TIMEOUT_MS || '900000', 10)
const LEGACY_SDK_MS = 10_000

function statsigBody() {
  return JSON.stringify({
    user: { userID: 'verify-statsig-explore-concurrency', statsigEnvironment: { tier: 'staging' } },
    hash: 'djb2',
    deltasResponseRequested: false,
  })
}

async function timed(label, fn) {
  const t0 = Date.now()
  try {
    const res = await fn()
    const ms = Date.now() - t0
    return { label, ms, ok: res.ok, status: res.status }
  } catch (e) {
    const ms = Date.now() - t0
    return { label, ms, ok: false, status: 0, error: String(e?.message || e) }
  }
}

async function statsigInit() {
  return fetch(`${BASE}/v1/statsig-proxy/initialize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: statsigBody(),
  })
}

async function exploreAllNetworks(signal) {
  return fetch(`${BASE}/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chainId: 'ALL_NETWORKS' }),
    signal,
  })
}

async function main() {
  // eslint-disable-next-line no-console
  console.log(`[verify] Backend: ${BASE}`)
  if (SKIP_EXPLORE) {
    // eslint-disable-next-line no-console
    console.log('[verify] VERIFY_SKIP_EXPLORE set — skipping ExploreStats (Statsig-only smoke).')
  }

  const health = await fetch(`${BASE}/v1/statsig-proxy/health`).catch(() => null)
  if (!health?.ok) {
    // eslint-disable-next-line no-console
    console.error(`[verify] FAIL: GET /v1/statsig-proxy/health not OK (is backend listening on ${BASE}?)`)
    process.exit(1)
  }
  // eslint-disable-next-line no-console
  console.log('[verify] Statsig health OK')

  const warm = await timed('statsig-init-warmup', statsigInit)
  // eslint-disable-next-line no-console
  console.log('[verify]', warm)
  if (!warm.ok) {
    // eslint-disable-next-line no-console
    console.error('[verify] FAIL: warmup initialize not OK')
    process.exit(1)
  }

  let explorePromise = Promise.resolve(
    /** @type {Response} */ ({
      ok: true,
      status: 204,
    }),
  )
  let exploreAborted = false
  const exploreStarted = Date.now()

  if (!SKIP_EXPLORE) {
    // eslint-disable-next-line no-console
    console.log(
      `[verify] POST ExploreStats ALL_NETWORKS started (may take minutes; timeout ${EXPLORE_TIMEOUT_MS}ms). Statsig parallel probe follows…`,
    )
    const ac = new AbortController()
    const t = setTimeout(() => {
      exploreAborted = true
      ac.abort()
    }, EXPLORE_TIMEOUT_MS)
    explorePromise = exploreAllNetworks(ac.signal).finally(() => clearTimeout(t))
  }

  await new Promise((r) => setTimeout(r, 150))

  // eslint-disable-next-line no-console
  console.log('[verify] Launching 8× POST /v1/statsig-proxy/initialize in parallel…')
  const parallelT0 = Date.now()
  const parallelInits = await Promise.all(
    Array.from({ length: 8 }, (_, i) => timed(`statsig-init-parallel-${i}`, statsigInit)),
  )
  // eslint-disable-next-line no-console
  console.log(`[verify] 8× parallel Statsig done in ${Date.now() - parallelT0}ms (wall clock).`)

  let exploreRes
  try {
    exploreRes = await explorePromise
  } catch (e) {
    if (exploreAborted) {
      exploreRes = { ok: false, status: 0 }
      // eslint-disable-next-line no-console
      console.warn('[verify] ExploreStats fetch aborted (timeout). Parallel Statsig results below still valid.')
    } else {
      throw e
    }
  }
  const exploreMs = Date.now() - exploreStarted

  // eslint-disable-next-line no-console
  console.log('[verify] ExploreStats ALL_NETWORKS:', {
    ms: exploreMs,
    ok: exploreRes.ok,
    status: exploreRes.status,
    skipped: SKIP_EXPLORE,
    abortedByTimeout: exploreAborted,
  })

  for (const row of parallelInits) {
    // eslint-disable-next-line no-console
    console.log('[verify]', row)
  }

  const bad = parallelInits.filter((r) => !r.ok)
  if (bad.length) {
    // eslint-disable-next-line no-console
    console.error('[verify] FAIL: some parallel initialize requests failed', bad)
    process.exit(1)
  }

  const maxMs = Math.max(...parallelInits.map((r) => r.ms))
  const overLegacy = parallelInits.filter((r) => r.ms >= LEGACY_SDK_MS).length

  if (maxMs > SLOW_MS) {
    // eslint-disable-next-line no-console
    console.error(
      `[verify] FAIL: max parallel Statsig initialize ${maxMs}ms > VERIFY_STATSIG_SLOW_MS=${SLOW_MS}`,
    )
    process.exit(1)
  }

  if (!SKIP_EXPLORE && exploreAborted) {
    // eslint-disable-next-line no-console
    console.error('[verify] FAIL: ExploreStats exceeded VERIFY_EXPLORE_TIMEOUT_MS (raise limit or use VERIFY_SKIP_EXPLORE=1 for Statsig-only).')
    process.exit(1)
  }

  if (!SKIP_EXPLORE && !exploreRes.ok) {
    // eslint-disable-next-line no-console
    console.error('[verify] FAIL: ExploreStats HTTP not OK', exploreRes.status)
    process.exit(1)
  }

  // eslint-disable-next-line no-console
  console.log('[verify] PASS:', {
    exploreMs: SKIP_EXPLORE ? null : exploreMs,
    maxParallelStatsigMs: maxMs,
    parallelCount: parallelInits.length,
    initsAtOrAboveOld10sSdkCeiling: overLegacy,
    thresholdMs: SLOW_MS,
  })

  if (overLegacy > 0) {
    // eslint-disable-next-line no-console
    console.warn(
      `[verify] NOTE: ${overLegacy} init(s) took ≥${LEGACY_SDK_MS}ms — would have risked old SDK default timeout; dev client now uses 60s networkTimeout.`,
    )
  }
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('[verify] FAIL:', e)
  process.exit(1)
})
