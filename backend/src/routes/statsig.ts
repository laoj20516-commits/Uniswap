/**
 * Statsig Local Implementation Routes
 *
 * Local implementation of Statsig API endpoints
 * Uses gatingFlags.ts to provide feature flag functionality without external Statsig API dependency
 * Supports all Statsig API endpoints: check_gate, get_experiment, get_dynamic_config, get_layer, log_event, initialize
 *
 * ## Frontend (already wired — no duplicate “local StatsigProvider” type)
 * The interface uses the **official** `@statsig/react-bindings` `StatsigProvider` via
 * `packages/uniswap/src/features/gating/StatsigProviderWrapper.tsx` and
 * `packages/uniswap/src/features/gating/statsigBaseConfig.ts`:
 * - `networkConfig.api` → same base as `GET/POST …/v1/statsig-proxy` (see `uniswapUrls.statsigProxyUrl`).
 * - Client SDK key for this router: `LOCAL_STATSIG_CLIENT_SDK_KEY` in `backend/src/constants.ts`, mirrored in
 *   `packages/uniswap/src/features/gating/constants.ts`; the app picks it automatically when the proxy/backend
 *   URL is local (see `resolveStatsigApiKeyFromInputs` in `statsigLocalResolution.ts`).
 * Gate/config payloads match `gatingFlags.ts` + `gatingConfigs.ts` so UI and API stay consistent.
 */

import type { Request, Response } from 'express'
import { Router as ExpressRouter } from 'express'
import { getLogger } from '../utils/logger.js'
import {
  FeatureFlagClient,
  getAllFeatureFlagNames,
} from './gatingFlags.js'
import {
  getAllDynamicConfigs,
  getDynamicConfigValue,
} from './gatingConfigs.js'
import { LOCAL_STATSIG_CLIENT_SDK_KEY } from '../constants.js'
import { getCurrentTimestamp } from '../services/time-helpers/index.js'
import { parseEnvJsonPayload } from '../utils/parseEnvJsonPayload.js'

/**
 * Statsig experiment id for Flashbots / private RPC tuning (client: `Experiments.PrivateRpc` → `'private_rpc'`).
 * Parameter keys must match `PrivateRpcProperties` in packages/uniswap/src/features/gating/experiments.ts:
 * `flashbots_enabled`, `refund_percent`, `flashbots_read_rpc_url`, `flashbots_mev_refunds_json`.
 *
 * - **Production:** values come from the Statsig console (via gateway `gating.interface.gateway.uniswap.org`).
 * - **Local proxy:** `POST /v1/statsig-proxy/get_experiment` with `{ "experimentName": "private_rpc" }` returns
 *   defaults below, or JSON from env {@link STATSIG_EXPERIMENT_PRIVATE_RPC_ENV} when set.
 */
export const STATSIG_PRIVATE_RPC_EXPERIMENT_NAME = 'private_rpc'

/** Env: full JSON object for local `private_rpc` experiment, e.g. `{"flashbots_enabled":true,"refund_percent":50}` */
export const STATSIG_EXPERIMENT_PRIVATE_RPC_ENV = 'STATSIG_EXPERIMENT_PRIVATE_RPC'

// Local feature flag storage
// Default values for feature flags (can be overridden via environment variables)
// 注意：如果功能标志不在这个列表中，将使用全局默认值（true = 全部启用）
const DEFAULT_FEATURE_FLAGS: Record<string, boolean> = {
  // 可以在这里设置特定功能标志的默认值
  // 如果不在列表中，默认值为 true（全部启用）
  datadog: false, // 示例：datadog 默认关闭
}

// Cache for feature flag values to avoid repeated calculations
const featureFlagCache = new Map<string, boolean>()

// Load feature flag overrides from environment variables
// Format: FEATURE_FLAG_<FLAG_NAME>=true|false
function loadFeatureFlagOverrides(): Record<string, boolean> {
  const overrides: Record<string, boolean> = {}

  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('FEATURE_FLAG_')) {
      const flagName = key.replace('FEATURE_FLAG_', '').toLowerCase()
      const flagValue = value?.toLowerCase() === 'true'
      overrides[flagName] = flagValue
      if (process.env.NODE_ENV === 'development') {
        getLogger().debug('Loaded feature flag override', { flagName, flagValue, envKey: key })
      }
    }
  }

  return overrides
}

let featureFlagOverrides = loadFeatureFlagOverrides()

/**
 * Get feature flag value with caching
 * Priority: Environment Variable Override > DEFAULT_FEATURE_FLAGS > true (default enabled)
 * @param gateName - Statsig gate name (e.g., 'uniswapx', 'embedded_wallet')
 * @returns boolean value for the gate (default: true - 全部默认启用)
 */
function getFeatureFlagValue(gateName: string): boolean {
  // Check cache first
  if (featureFlagCache.has(gateName)) {
    return featureFlagCache.get(gateName)!
  }

  let value: boolean

  // Check environment variable override first (highest priority)
  if (gateName in featureFlagOverrides) {
    value = featureFlagOverrides[gateName]
  }
  // Check default values
  else if (gateName in DEFAULT_FEATURE_FLAGS) {
    value = DEFAULT_FEATURE_FLAGS[gateName]
  }
  // Default to true for all unknown flags (全部默认启用)
  else {
    value = true
  }

  // Cache the result
  featureFlagCache.set(gateName, value)
  return value
}

/**
 * Clear feature flag cache (useful for testing or when overrides change)
 */
export function clearFeatureFlagCache(): void {
  featureFlagCache.clear()
}

/**
 * Reload feature flag overrides from environment variables
 */
export function reloadFeatureFlagOverrides(): void {
  clearFeatureFlagCache()
  featureFlagOverrides = loadFeatureFlagOverrides()
  getLogger().info('Feature flag overrides reloaded', {
    overrideCount: Object.keys(featureFlagOverrides).length,
  })
}

/**
 * Get all feature flags for a client type
 */
function getAllFlagsForClient(client: FeatureFlagClient = FeatureFlagClient.Web): Record<string, boolean> {
  const flagNames = getAllFeatureFlagNames(client)
  const flags: Record<string, boolean> = {}

  for (const flagName of flagNames) {
    flags[flagName] = getFeatureFlagValue(flagName)
  }

  return flags
}

/** Default local `private_rpc` experiment (aligned with frontend defaults). */
const DEFAULT_PRIVATE_RPC_EXPERIMENT: Record<string, unknown> = {
  flashbots_enabled: true,
  refund_percent: 50,
  flashbots_read_rpc_url: '',
  flashbots_mev_refunds_json: '',
}

function getLocalPrivateRpcExperimentValue(): Record<string, unknown> {
  const raw = process.env[STATSIG_EXPERIMENT_PRIVATE_RPC_ENV]
  const parsed = parseEnvJsonPayload(raw)
  if (raw !== undefined && String(raw).trim() !== '') {
    if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return { ...DEFAULT_PRIVATE_RPC_EXPERIMENT, ...(parsed as Record<string, unknown>) }
    }
    getLogger().warn('Invalid JSON for private_rpc experiment env', {
      env: STATSIG_EXPERIMENT_PRIVATE_RPC_ENV,
    })
  }
  return { ...DEFAULT_PRIVATE_RPC_EXPERIMENT }
}

/**
 * Statsig API request/response types
 */
interface StatsigUser {
  userID?: string
  customIDs?: Record<string, string>
  email?: string
  [key: string]: unknown
}

interface CheckGateRequest extends Record<string, unknown> {
  gateName: string
  user?: StatsigUser
}

interface CheckGateResponse {
  value: boolean
  name: string
  ruleID: string
  groupName?: string
  idType?: string
  secondaryExposures?: unknown[]
}

interface GetExperimentRequest extends Record<string, unknown> {
  experimentName: string
  user?: StatsigUser
}

interface GetExperimentResponse {
  value: Record<string, unknown>
  name: string
  groupName: string
  ruleID: string
  idType?: string
  secondaryExposures?: unknown[]
}

interface GetDynamicConfigRequest extends Record<string, unknown> {
  configName: string
  user?: StatsigUser
}

interface GetDynamicConfigResponse {
  value: Record<string, unknown>
  name: string
  ruleID: string
  idType?: string
  secondaryExposures?: unknown[]
}

interface GetLayerRequest extends Record<string, unknown> {
  layerName: string
  user?: StatsigUser
}

interface GetLayerResponse {
  value: Record<string, unknown>
  name: string
  ruleID: string
  idType?: string
  secondaryExposures?: unknown[]
}

interface LogEventRequest {
  events: Array<{
    eventName: string
    value?: string | number
    metadata?: Record<string, unknown>
    user?: StatsigUser
    time?: number
  }>
}

interface InitializeRequest {
  user?: StatsigUser
  sinceTime?: number
}

interface InitializeResponse {
  feature_gates: Record<string, CheckGateResponse>
  dynamic_configs: Record<string, GetDynamicConfigResponse>
  layer_configs: Record<string, GetLayerResponse>
  has_updates: boolean
  time: number
}

const router = ExpressRouter()

// Set CORS headers for all routes
router.use((_req: Request, res: Response, next) => {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader(
    'access-control-allow-headers',
    'Content-Type, Authorization, statsig-api-key, X-API-Key'
  )
  res.setHeader('access-control-allow-credentials', 'true')
  next()
})

// Handle OPTIONS requests
router.options('*', (_req: Request, res: Response) => {
  res.status(200).end()
})

/**
 * Helper function to create a standard Statsig response
 */
function createGateResponse(
  gateName: string,
  value: boolean,
  user?: StatsigUser
): CheckGateResponse {
  return {
    value,
    name: gateName,
    ruleID: 'local-rule',
    groupName: value ? 'enabled' : 'disabled',
    idType: user?.userID ? 'userID' : undefined,
    secondaryExposures: [],
  }
}

/**
 * Helper function to validate request body
 */
function validateRequestBody<T extends Record<string, unknown>>(
  body: unknown,
  requiredFields: (keyof T)[]
): { valid: boolean; body?: T; error?: string } {
  if (!body || typeof body !== 'object') {
    return { valid: false, error: 'Request body must be an object' }
  }

  const typedBody = body as T
  for (const field of requiredFields) {
    if (!(field in typedBody) || typedBody[field] === undefined || typedBody[field] === null) {
      return { valid: false, error: `Missing required field: ${String(field)}` }
    }
  }

  return { valid: true, body: typedBody }
}

/**
 * POST /v1/statsig-proxy/check_gate
 * Check if a feature gate is enabled
 */
router.post('/check_gate', (req: Request, res: Response) => {
  try {
    const validation = validateRequestBody<CheckGateRequest>(req.body, ['gateName'])
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error || 'Invalid request body',
      })
    }

    const { gateName, user } = validation.body!
    const value = getFeatureFlagValue(gateName)
    const response = createGateResponse(gateName, value, user)

    if (process.env.NODE_ENV === 'development') {
      let source = 'default-enabled'
      if (gateName in featureFlagOverrides) {
        source = 'env-override'
      } else if (gateName in DEFAULT_FEATURE_FLAGS) {
        source = 'config-default'
      }

      getLogger().debug('Statsig check_gate', {
        gateName,
        value,
        userID: user?.userID,
        source,
      })
    }

    res.json(response)
  } catch (error) {
    getLogger().error('Error in check_gate', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/get_experiment
 * Get experiment configuration.
 *
 * For {@link STATSIG_PRIVATE_RPC_EXPERIMENT_NAME}, returns local defaults or
 * {@link STATSIG_EXPERIMENT_PRIVATE_RPC_ENV} JSON. Other experiment names still return `{}` locally.
 */
router.post('/get_experiment', (req: Request, res: Response) => {
  try {
    const validation = validateRequestBody<GetExperimentRequest>(req.body, ['experimentName'])
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error || 'Invalid request body',
      })
    }

    const { experimentName, user } = validation.body!

    const value: Record<string, unknown> =
      experimentName === STATSIG_PRIVATE_RPC_EXPERIMENT_NAME
        ? getLocalPrivateRpcExperimentValue()
        : {}

    const response: GetExperimentResponse = {
      value,
      name: experimentName,
      groupName: 'control',
      ruleID: 'local-rule',
      idType: user?.userID ? 'userID' : undefined,
      secondaryExposures: [],
    }

    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('Statsig get_experiment', {
        experimentName,
        userID: user?.userID,
        valueKeys: Object.keys(value),
      })
    }

    res.json(response)
  } catch (error) {
    getLogger().error('Error in get_experiment', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/get_dynamic_config
 * Get dynamic configuration
 */
router.post('/get_dynamic_config', (req: Request, res: Response) => {
  try {
    const validation = validateRequestBody<GetDynamicConfigRequest>(req.body, ['configName'])
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error || 'Invalid request body',
      })
    }

    const { configName, user } = validation.body!

    // Get dynamic config value from gatingConfigs
    const configValue = getDynamicConfigValue(configName)

    const response: GetDynamicConfigResponse = {
      value: configValue,
      name: configName,
      ruleID: 'local-rule',
      idType: user?.userID ? 'userID' : undefined,
      secondaryExposures: [],
    }

    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('Statsig get_dynamic_config', {
        configName,
        userID: user?.userID,
        valueKeys: Object.keys(configValue),
      })
    }

    res.json(response)
  } catch (error) {
    getLogger().error('Error in get_dynamic_config', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/get_layer
 * Get layer configuration
 */
router.post('/get_layer', (req: Request, res: Response) => {
  try {
    const validation = validateRequestBody<GetLayerRequest>(req.body, ['layerName'])
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.error || 'Invalid request body',
      })
    }

    const { layerName, user } = validation.body!

    // Default layer config (empty)
    const response: GetLayerResponse = {
      value: {},
      name: layerName,
      ruleID: 'local-rule',
      idType: user?.userID ? 'userID' : undefined,
      secondaryExposures: [],
    }

    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('Statsig get_layer', {
        layerName,
        userID: user?.userID,
      })
    }

    res.json(response)
  } catch (error) {
    getLogger().error('Error in get_layer', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/log_event
 * Log events (no-op in local implementation, but logs for debugging)
 */
router.post('/log_event', (req: Request, res: Response) => {
  try {
    const body = req.body as LogEventRequest
    const { events } = body

    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('Statsig log_event', {
        eventCount: events?.length || 0,
        events: events?.map((e) => ({
          name: e.eventName,
          value: e.value,
          time: e.time,
        })),
      })
    }

    // Return success response (Statsig API format)
    res.json({
      success: true,
    })
  } catch (error) {
    getLogger().error('Error in log_event', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/initialize
 * Initialize Statsig client with all feature gates and configs
 */
router.post('/initialize', (req: Request, res: Response) => {
  try {
    const body = req.body as InitializeRequest
    const { user } = body

    // Determine client type (default to Web)
    // In a real implementation, this could be determined from user agent or request headers
    const client = FeatureFlagClient.Web
    const allFlags = getAllFlagsForClient(client)

    // Build feature gates response
    const feature_gates: Record<string, CheckGateResponse> = {}
    for (const [gateName, value] of Object.entries(allFlags)) {
      feature_gates[gateName] = createGateResponse(gateName, value, user)
    }

    // Build dynamic configs response
    const allDynamicConfigs = getAllDynamicConfigs()
    const dynamic_configs: Record<string, GetDynamicConfigResponse> = {}
    for (const [configName, configValue] of Object.entries(allDynamicConfigs)) {
      dynamic_configs[configName] = {
        value: configValue,
        name: configName,
        ruleID: 'local-rule',
        idType: user?.userID ? 'userID' : undefined,
        secondaryExposures: [],
      }
    }

    // Build layer configs response (empty for now)
    const layer_configs: Record<string, GetLayerResponse> = {}

    const response: InitializeResponse = {
      feature_gates,
      dynamic_configs,
      layer_configs,
      has_updates: true,
      time: getCurrentTimestamp(),
    }

    if (process.env.NODE_ENV === 'development') {
      getLogger().debug('Statsig initialize', {
        userID: user?.userID,
        gateCount: Object.keys(feature_gates).length,
        enabledCount: Object.values(feature_gates).filter((g) => g.value).length,
        configCount: Object.keys(dynamic_configs).length,
      })
    }

    res.json(response)
  } catch (error) {
    getLogger().error('Error in initialize', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/rgstr
 * Statsig JS client session/analytics registration - noop for local implementation
 */
router.post('/rgstr', (_req: Request, res: Response) => {
  res.status(200).json({})
})

/**
 * GET /v1/statsig-proxy/sdk-config
 * 返回本地 Statsig Client SDK Key，供前端或工具获取
 * 前端使用本地代理时可自动配置，无需手动设置
 */
router.get('/sdk-config', (_req: Request, res: Response) => {
  res.json({
    clientKey: LOCAL_STATSIG_CLIENT_SDK_KEY,
    proxyUrl: '/v1/statsig-proxy',
    note: 'Local Statsig implementation - use this clientKey when STATSIG_PROXY_URL_OVERRIDE points to local backend',
  })
})

/**
 * GET /v1/statsig-proxy/health
 * Health check endpoint
 */
router.get('/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'statsig-local',
    timestamp: getCurrentTimestamp(),
    version: '1.0.0',
  })
})

/**
 * GET /v1/statsig-proxy/flags
 * Get all feature flags (for debugging)
 */
router.get('/flags', (_req: Request, res: Response) => {
  try {
    const webFlags = getAllFlagsForClient(FeatureFlagClient.Web)
    const walletFlags = getAllFlagsForClient(FeatureFlagClient.Wallet)

    res.json({
      web: webFlags,
      wallet: walletFlags,
      defaults: DEFAULT_FEATURE_FLAGS,
      overrides: featureFlagOverrides,
      cacheSize: featureFlagCache.size,
      totalFlags: {
        web: Object.keys(webFlags).length,
        wallet: Object.keys(walletFlags).length,
      },
    })
  } catch (error) {
    getLogger().error('Error in flags endpoint', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

/**
 * POST /v1/statsig-proxy/reload
 * Reload feature flag overrides from environment variables (for testing/debugging)
 */
router.post('/reload', (_req: Request, res: Response) => {
  try {
    reloadFeatureFlagOverrides()
    getLogger().info('Feature flag overrides reloaded')
    res.json({
      success: true,
      message: 'Feature flag overrides reloaded',
      timestamp: getCurrentTimestamp(),
    })
  } catch (error) {
    getLogger().error('Error in reload endpoint', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        message: error instanceof Error ? error.message : String(error),
      })
    }
  }
})

export default router
