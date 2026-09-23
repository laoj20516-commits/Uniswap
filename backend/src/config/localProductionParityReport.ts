/**
 * Local production-parity closed loop: backend startup + verify script diagnostics.
 *
 * Frontend Statsig modes:
 *   - **local-statsig-router** (default in .env.defaults): `/v1/statsig-proxy` → backend statsig.ts
 *     Full offline gating via gatingFlags + gatingConfigs + FEATURE_FLAG_* / tier rules.
 *   - **production-gating-proxy**: `/api/gating` → Cloudflare Gateway → Statsig console (needs Client SDK Key)
 *
 * Embedded Wallet API: `/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/*` → local stub or upstream forward.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getBackendGraphQLHttpPath } from '../graphql/graphqlHttpPath.js'
import { buildLocalStatsigInitializeResponse } from '../routes/statsig.js'
import { isEmbeddedWalletLocalStubEnabled } from '../services/embeddedWalletLocalStub.js'
import { resolveEmbeddedWalletStubWalletAddress } from '../services/embeddedWalletLocalStubSigning.js'
import { getLogger } from '../utils/logger.js'
import { getBackendWebDir, getRepoRootDir } from '../utils/runtimePaths.js'
import { loadRepoEnvDefaultsOnce } from './loadRepoEnvDefaults.js'
import {
  isGatingUseLocal,
  isProductionGatingProxyOverride,
  LOCAL_GATING_API_MOUNT,
  LOCAL_STATSIG_ROUTER_MOUNT,
  PRODUCTION_GATING_GATEWAY_BASE,
} from './statsigProductionPaths.js'

export type StatsigFrontendMode =
  | 'production-gating-proxy'
  | 'local-statsig-router'
  | 'statsig-disabled'

export interface LocalProductionParityReport {
  statsig: {
    frontendMode: StatsigFrontendMode
    frontendProxyOverride: string
    hasClientSdkKey: boolean
    /** Backend always mounts both; frontend picks one via STATSIG_PROXY_URL_OVERRIDE. */
    backendRoutes: {
      gatingProxy: string
      localStatsigRouter: string
    }
    localEmbeddedWalletGateValue: boolean | null
    /** Informational notes (not necessarily problems). */
    info: string[]
    warnings: string[]
    errors: string[]
  }
  embeddedWallet: {
    localStubEnabled: boolean
    stubWalletAddress: string | null
    connectRoute: string
    warnings: string[]
    errors: string[]
  }
  localData: {
    unifiedDataSourceExists: boolean
    localTokensExists: boolean
    connectFixtureDir: string | null
    connectFixtureDirExists: boolean
    localDataTier: string | undefined
    useLocalOnly: string | undefined
    warnings: string[]
  }
  /** Production Trading API + Gas Service mounts (frontend setupProxy paths). */
  tradingApi: {
    quotePath: string
    gasFeePath: string
    graphqlPath: string
    info: string[]
  }
  ok: boolean
}

function envTruthy(key: string): boolean {
  const v = (process.env[key] ?? '').trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes'
}

function resolveFrontendStatsigProxyOverride(): string {
  return (
    process.env.REACT_APP_STATSIG_PROXY_URL_OVERRIDE?.trim() ||
    process.env.STATSIG_PROXY_URL_OVERRIDE?.trim() ||
    ''
  )
}

function hasStatsigClientSdkKey(): boolean {
  return Boolean(
    (process.env.REACT_APP_STATSIG_API_KEY ?? '').trim() ||
      (process.env.STATSIG_API_KEY ?? '').trim(),
  )
}

export function detectStatsigFrontendMode(): StatsigFrontendMode {
  if (envTruthy('REACT_APP_STATSIG_DISABLED')) {
    return 'statsig-disabled'
  }
  const override = resolveFrontendStatsigProxyOverride()
  if (isProductionGatingProxyOverride(override)) {
    return 'production-gating-proxy'
  }
  return 'local-statsig-router'
}

/** Local statsig.ts gate value for embedded_wallet (development tier); null if unavailable. */
export function readLocalStatsigEmbeddedWalletGate(): boolean | null {
  try {
    const init = buildLocalStatsigInitializeResponse({
      user: { statsigEnvironment: { tier: 'development' } },
    })
    const gate = init.feature_gates?.embedded_wallet
    return gate && typeof gate.value === 'boolean' ? gate.value : null
  } catch {
    return null
  }
}

function resolveConnectFixtureDir(): string | null {
  const explicit = (process.env.CONNECT_RPC_FIXTURE_DIR ?? '').trim()
  const repoRoot = getRepoRootDir()
  if (explicit) {
    return path.resolve(repoRoot, explicit)
  }
  const fallback = path.join(repoRoot, 'apps', 'web', 'public', 'connect-rest-fixtures')
  return fallback
}

export function buildLocalProductionParityReport(): LocalProductionParityReport {
  loadRepoEnvDefaultsOnce()

  const statsigInfo: string[] = []
  const statsigWarnings: string[] = []
  const statsigErrors: string[] = []
  const ewWarnings: string[] = []
  const ewErrors: string[] = []
  const dataWarnings: string[] = []

  const frontendMode = detectStatsigFrontendMode()
  const frontendProxyOverride = resolveFrontendStatsigProxyOverride()
  const hasClientSdkKey = hasStatsigClientSdkKey()
  const gatingUseLocal = isGatingUseLocal()

  if (frontendMode === 'local-statsig-router') {
    statsigInfo.push(
      `Full local Statsig: ${LOCAL_STATSIG_ROUTER_MOUNT} → backend statsig.ts (initialize/check_gate/get_experiment/get_dynamic_config). Gates from FEATURE_FLAG_* + tier rules; no Statsig console required.`,
    )
    if (gatingUseLocal) {
      statsigInfo.push(
        `${LOCAL_GATING_API_MOUNT} also mounts local statsig.ts (GATING_USE_LOCAL=1) for apps that still target /api/gating.`,
      )
    }
    const embeddedGate = readLocalStatsigEmbeddedWalletGate()
    if (embeddedGate === false) {
      statsigWarnings.push(
        'embedded_wallet gate is false for development tier — set FEATURE_FLAG_EMBEDDED_WALLET=true in .env if you need Embedded Wallet UI locally.',
      )
    }
  } else if (frontendMode === 'production-gating-proxy') {
    if (gatingUseLocal) {
      statsigInfo.push(
        `Frontend targets ${LOCAL_GATING_API_MOUNT} with GATING_USE_LOCAL=1 — both ${LOCAL_GATING_API_MOUNT} and ${LOCAL_STATSIG_ROUTER_MOUNT} serve local statsig.ts.`,
      )
    } else {
      if (!hasClientSdkKey) {
        statsigErrors.push(
          `STATSIG_PROXY_URL_OVERRIDE=${LOCAL_GATING_API_MOUNT} but REACT_APP_STATSIG_API_KEY / STATSIG_API_KEY is empty — frontend cannot POST ${LOCAL_GATING_API_MOUNT}/initialize. Run: yarn workspace backend fetch:statsig-client-key:write`,
        )
      }
      statsigWarnings.push(
        `Production gating proxy (${LOCAL_GATING_API_MOUNT} → ${PRODUCTION_GATING_GATEWAY_BASE}). Gate values from Statsig console, not FEATURE_FLAG_*.`,
      )
    }
  } else if (frontendMode === 'statsig-disabled') {
    statsigWarnings.push(
      'REACT_APP_STATSIG_DISABLED=true — feature gates will not initialize from network.',
    )
  }

  const webDir = getBackendWebDir()
  const unifiedPath = path.join(webDir, 'unifiedDataSource.json')
  const tokensPath = path.join(webDir, 'localTokens.json')
  const fixtureDir = resolveConnectFixtureDir()

  const embeddedStub = isEmbeddedWalletLocalStubEnabled()
  let stubWalletAddress: string | null = null
  if (embeddedStub) {
    try {
      stubWalletAddress = resolveEmbeddedWalletStubWalletAddress()
    } catch (error) {
      ewErrors.push(
        `Embedded wallet local stub enabled but wallet address resolution failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      )
    }
  } else if (
    frontendMode === 'local-statsig-router' &&
    readLocalStatsigEmbeddedWalletGate() === true
  ) {
    ewWarnings.push(
      'embedded_wallet gate is on but EMBEDDED_WALLET_LOCAL_STUB is off — Passkey/CreateWallet requests forward upstream (needs network + Reown origin). Set EMBEDDED_WALLET_LOCAL_STUB=1 for full offline Embedded Wallet.',
    )
  } else if (!embeddedStub) {
    ewWarnings.push(
      'EMBEDDED_WALLET_LOCAL_STUB is off — Passkey/CreateWallet requests forward to upstream (needs network + Reown origin).',
    )
  }

  if (!fs.existsSync(unifiedPath)) {
    dataWarnings.push(
      'Missing backend/src/web/unifiedDataSource.json — run yarn workspace backend consolidate:unified-data-source',
    )
  }
  if (!fs.existsSync(tokensPath)) {
    dataWarnings.push('Missing backend/src/web/localTokens.json')
  }
  if (fixtureDir && !fs.existsSync(fixtureDir)) {
    dataWarnings.push(`CONNECT_RPC fixture dir missing: ${fixtureDir}`)
  }

  const localEmbeddedWalletGate = readLocalStatsigEmbeddedWalletGate()

  const report: LocalProductionParityReport = {
    statsig: {
      frontendMode,
      frontendProxyOverride:
        frontendProxyOverride || `(default: ${LOCAL_STATSIG_ROUTER_MOUNT} via backend)`,
      hasClientSdkKey,
      backendRoutes: {
        gatingProxy: gatingUseLocal
          ? `${LOCAL_GATING_API_MOUNT} → backend/src/routes/statsig.ts (GATING_USE_LOCAL)`
          : `${LOCAL_GATING_API_MOUNT} → ${PRODUCTION_GATING_GATEWAY_BASE}`,
        localStatsigRouter: `${LOCAL_STATSIG_ROUTER_MOUNT} → backend/src/routes/statsig.ts`,
      },
      localEmbeddedWalletGateValue: localEmbeddedWalletGate,
      info: statsigInfo,
      warnings: statsigWarnings,
      errors: statsigErrors,
    },
    embeddedWallet: {
      localStubEnabled: embeddedStub,
      stubWalletAddress,
      connectRoute: '/v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/*',
      warnings: ewWarnings,
      errors: ewErrors,
    },
    localData: {
      unifiedDataSourceExists: fs.existsSync(unifiedPath),
      localTokensExists: fs.existsSync(tokensPath),
      connectFixtureDir: fixtureDir,
      connectFixtureDirExists: fixtureDir ? fs.existsSync(fixtureDir) : false,
      localDataTier: process.env.LOCAL_DATA_TIER?.trim(),
      useLocalOnly: process.env.USE_LOCAL_ONLY?.trim(),
      warnings: dataWarnings,
    },
    tradingApi: {
      quotePath: '/api/trading/v1/quote',
      gasFeePath: '/api/v1/gas-fee',
      graphqlPath: getBackendGraphQLHttpPath(),
      info: [
        'Gas Service must mount on /api before Cloudflare Gateway proxy (POST /api/v1/gas-fee).',
        'Trading API mounts at /api/trading (POST /api/trading/v1/quote).',
        'GraphQL mounts at getBackendGraphQLHttpPath() — verify with yarn workspace backend verify:local-production-parity.',
      ],
    },
    ok: statsigErrors.length === 0 && ewErrors.length === 0 && fs.existsSync(unifiedPath),
  }

  return report
}

export function logLocalProductionParityReportAtStartup(port: number): void {
  if (process.env.BACKEND_CLI_QUIET_STARTUP === '1' || process.env.NODE_ENV === 'test') {
    return
  }

  const report = buildLocalProductionParityReport()
  const logger = getLogger()

  logger.info('[localProductionParity] Backend closed-loop summary', {
    port,
    ok: report.ok,
    statsigFrontendMode: report.statsig.frontendMode,
    statsigProxyOverride: report.statsig.frontendProxyOverride,
    hasStatsigClientSdkKey: report.statsig.hasClientSdkKey,
    embeddedWalletLocalStub: report.embeddedWallet.localStubEnabled,
    embeddedWalletStubAddress: report.embeddedWallet.stubWalletAddress,
    localEmbeddedWalletGate: report.statsig.localEmbeddedWalletGateValue,
    localDataTier: report.localData.localDataTier,
    useLocalOnly: report.localData.useLocalOnly,
    unifiedDataSource: report.localData.unifiedDataSourceExists,
    connectFixtures: report.localData.connectFixtureDirExists,
    verify: `yarn workspace backend verify:local-production-parity`,
  })

  for (const msg of report.statsig.info) {
    logger.info(`[localProductionParity] ${msg}`)
  }

  for (const msg of [
    ...report.statsig.warnings,
    ...report.embeddedWallet.warnings,
    ...report.localData.warnings,
  ]) {
    logger.warn(`[localProductionParity] ${msg}`)
  }
  for (const msg of [...report.statsig.errors, ...report.embeddedWallet.errors]) {
    logger.error(`[localProductionParity] ${msg}`)
  }
}
