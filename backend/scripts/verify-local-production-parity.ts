/**
 * HTTP + env verification for local production-parity closed loop (Statsig gating + Embedded Wallet stub + local data).
 *
 * Usage (backend must be running on BACKEND_PORT, default 4000):
 *   yarn workspace backend verify:local-production-parity
 */
import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import { runProductionParityHttpProbes } from '../src/config/localProductionParityHttpProbes.js'
import { buildLocalProductionParityReport } from '../src/config/localProductionParityReport.js'
import {
  localGatingApiPath,
  resolveStatsigClientSdkKeyFromEnv,
  STATSIG_SDK_ENDPOINTS,
  STATSIG_SDK_TYPE_REACT_CLIENT,
} from '../src/config/statsigProductionPaths.js'

loadRepoEnvDefaultsOnce()

const port = Number(process.env.BACKEND_PORT || 4000)
const base = (process.env.VERIFY_LOCAL_PARITY_BASE ?? `http://127.0.0.1:${port}`).replace(/\/$/, '')

async function fetchJson(
  url: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; body: unknown }> {
  try {
    const res = await fetch(url, init)
    const text = await res.text()
    let body: unknown = text
    try {
      body = JSON.parse(text)
    } catch {
      /* plain text */
    }
    return { ok: res.ok, status: res.status, body }
  } catch (error) {
    return {
      ok: false,
      status: 0,
      body: error instanceof Error ? error.message : String(error),
    }
  }
}

function hasStatsigInitializePayload(body: unknown): boolean {
  if (!body || typeof body !== 'object') {
    return false
  }
  const record = body as Record<string, unknown>
  return (
    record.feature_gates != null ||
    record.dynamic_configs != null ||
    record.has_updates !== undefined
  )
}

function hasEmbeddedWalletChallengePayload(body: unknown): boolean {
  if (!body || typeof body !== 'object') {
    return false
  }
  const challengeOptions = (body as Record<string, unknown>).challengeOptions
  return typeof challengeOptions === 'string' && challengeOptions.length > 0
}

async function main(): Promise<void> {
  const report = buildLocalProductionParityReport()
  let exitCode = report.ok ? 0 : 1

  console.log('\n=== Local production parity (env / filesystem) ===')
  console.log(JSON.stringify(report, null, 2))

  console.log('\n=== HTTP probes (production route mounts) ===')
  const httpSummary = await runProductionParityHttpProbes(base)
  for (const probe of httpSummary.probes) {
    const statusLabel = probe.passed ? 'OK' : 'FAIL'
    console.log(`${statusLabel} ${probe.label} → ${probe.status}`, probe.detail ?? '')
  }
  if (!httpSummary.ok) {
    for (const failure of httpSummary.failures) {
      console.error(`HTTP probe failed: ${failure}`)
    }
    exitCode = 1
  }

  console.log('\n=== HTTP probes (gating / embedded wallet) ===')

  const localHealth = await fetchJson(`${base}/v1/statsig-proxy/health`)
  console.log(`GET /v1/statsig-proxy/health → ${localHealth.status}`, localHealth.body)
  if (!localHealth.ok) {
    console.error('Backend not reachable or statsig local router unhealthy')
    exitCode = 1
  }

  const localFlags = await fetchJson(`${base}/v1/statsig-proxy/flags?tier=development`)
  if (localFlags.ok && localFlags.body && typeof localFlags.body === 'object') {
    const web = (localFlags.body as { web?: Record<string, boolean> }).web
    console.log(
      `GET /v1/statsig-proxy/flags?tier=development → embedded_wallet=${String(
        web?.embedded_wallet,
      )} (local statsig router)`,
    )
  }

  if (report.statsig.frontendMode === 'production-gating-proxy') {
    const clientKey = resolveStatsigClientSdkKeyFromEnv()
    if (!clientKey) {
      console.error(
        'Production gating mode requires REACT_APP_STATSIG_API_KEY / STATSIG_API_KEY — run: yarn workspace backend fetch:statsig-client-key:write',
      )
      exitCode = 1
    } else {
      const initPath = localGatingApiPath(STATSIG_SDK_ENDPOINTS.initialize)
      const gatingInit = await fetchJson(`${base}${initPath}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'statsig-api-key': clientKey,
          'statsig-sdk-type': STATSIG_SDK_TYPE_REACT_CLIENT,
        },
        body: JSON.stringify({
          user: { userID: 'local-parity-verify', statsigEnvironment: { tier: 'development' } },
          hash: 'djb2',
        }),
      })
      console.log(`POST ${initPath} → ${gatingInit.status}`, gatingInit.body)
      if (!gatingInit.ok || !hasStatsigInitializePayload(gatingInit.body)) {
        console.error(
          `Gating proxy failed — expected 200 + feature_gates from production gateway via ${initPath} (not GET sdk-config; that is local-only)`,
        )
        exitCode = 1
      }

      const gatePath = localGatingApiPath(STATSIG_SDK_ENDPOINTS.checkGate)
      const gateProbe = await fetchJson(`${base}${gatePath}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'statsig-api-key': clientKey,
          'statsig-sdk-type': STATSIG_SDK_TYPE_REACT_CLIENT,
        },
        body: JSON.stringify({
          gateName: 'embedded_wallet',
          user: { userID: 'local-parity-verify', statsigEnvironment: { tier: 'development' } },
        }),
      })
      console.log(`POST ${gatePath} (embedded_wallet) → ${gateProbe.status}`, gateProbe.body)
      if (!gateProbe.ok) {
        console.error('Gating check_gate probe failed')
        exitCode = 1
      }
    }
  }

  if (report.embeddedWallet.localStubEnabled) {
    const challengePath = '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/Challenge'
    const challenge = await fetchJson(`${base}${challengePath}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'connect-protocol-version': '1',
        origin: 'http://localhost:3000',
      },
      body: JSON.stringify({ type: 1, action: 'PASSKEY_REGISTRATION' }),
    })
    console.log(`POST ${challengePath} (stub) → ${challenge.status}`, challenge.body)
    if (!challenge.ok || !hasEmbeddedWalletChallengePayload(challenge.body)) {
      console.error(
        'Embedded wallet local stub Challenge failed — expected 200 + challengeOptions (POST with Origin, not GET ChallengeRegistration)',
      )
      exitCode = 1
    }
  }

  console.log(`\nResult: ${exitCode === 0 ? 'OK' : 'FAILED'} (exit ${exitCode})`)
  process.exit(exitCode)
}

void main()
