import { _getInstance } from '@statsig/client-core'
import { LOCAL_STATSIG_CLIENT_SDK_KEY } from 'uniswap/src/features/gating/constants'
import type { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper'
import {
  deleteCachedBootstrappedStatsigClient,
  getCachedBootstrappedStatsigClient,
  resetBootstrappedStatsigClients,
  setCachedBootstrappedStatsigClient,
} from 'uniswap/src/features/gating/sdk/bootstrappedStatsigClientCache'
import { buildBootstrappedStatsigInstanceKey } from 'uniswap/src/features/gating/sdk/buildBootstrappedStatsigInstanceKey'
import {
  gateValuesFromInitializePayload,
  serializeStatsigInitializeBootstrapJson,
  type StatsigInitializePayload,
} from 'uniswap/src/features/gating/sdk/serializeStatsigInitializeBootstrapJson'
import {
  getBootstrapStatsigClientConstructor,
  type StatsigUser,
} from 'uniswap/src/features/gating/sdk/statsigJestReactBindings'
import {
  buildStatsigBootstrapJson,
  JEST_STATSIG_SDK_KEY,
} from 'uniswap/src/features/gating/statsigBootstrapJson'

export type CreateBootstrappedStatsigClientOptions = {
  enableStatsigEventLogging?: boolean
  /** Defaults to {@link LOCAL_STATSIG_CLIENT_SDK_KEY}; Jest uses {@link JEST_STATSIG_SDK_KEY}. */
  sdkKeyPrefix?: string
  overrideAdapter?: LocalOverrideAdapterWrapper
  /** Populates bootstrap `dynamic_configs` for `getExperiment` / `getExperimentValue`. */
  experimentValues?: Record<string, Record<string, unknown>>
}

export { resetBootstrappedStatsigClients }

function resolveBootstrappedClientOptions(options: CreateBootstrappedStatsigClientOptions = {}): {
  enableStatsigEventLogging: boolean
  sdkKeyPrefix: string
} {
  return {
    enableStatsigEventLogging: options.enableStatsigEventLogging ?? false,
    sdkKeyPrefix: options.sdkKeyPrefix ?? LOCAL_STATSIG_CLIENT_SDK_KEY,
  }
}

/** Local dev SDK key must never open Statsig cloud sockets (rgstr / featureassets / prodregistry). */
function shouldPreventStatsigCloudNetwork(
  enableStatsigEventLogging: boolean,
  sdkKeyPrefix: string,
): boolean {
  if (!enableStatsigEventLogging) {
    return true
  }
  return sdkKeyPrefix === LOCAL_STATSIG_CLIENT_SDK_KEY
}

/**
 * Synchronous in-memory Statsig client (local fork of official bootstrap path).
 * No network when `enableStatsigEventLogging` is false — pairs with bootstrap JSON from
 * {@link buildStatsigBootstrapJson} or {@link serializeStatsigInitializeBootstrapJson}.
 */
export function createBootstrappedStatsigClient(
  instanceKey: string,
  user: StatsigUser,
  bootstrapJson: string,
  options: CreateBootstrappedStatsigClientOptions = {},
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  const { enableStatsigEventLogging, sdkKeyPrefix } = resolveBootstrappedClientOptions(options)
  const { overrideAdapter } = options
  const preventCloudNetwork = shouldPreventStatsigCloudNetwork(
    enableStatsigEventLogging,
    sdkKeyPrefix,
  )

  const cached = getCachedBootstrappedStatsigClient(instanceKey)
  if (cached) {
    cached.dataAdapter.setData(bootstrapJson)
    cached.initializeSync()
    return cached
  }

  const StatsigCtor = getBootstrapStatsigClientConstructor()
  const clientOptions = {
    disableLogging: !enableStatsigEventLogging,
    networkConfig: preventCloudNetwork
      ? {
          preventAllNetworkTraffic: true,
        }
      : {},
    environment: { tier: 'development' as const },
    ...(overrideAdapter ? { overrideAdapter } : {}),
  }

  const client = getOrCreateBootstrappedStatsigClientInstance(
    StatsigCtor,
    instanceKey,
    user,
    clientOptions,
  )
  client.dataAdapter.setData(bootstrapJson)
  client.initializeSync()
  setCachedBootstrappedStatsigClient(instanceKey, client)
  return client
}

/**
 * Align with production `StatsigClient.instance(sdkKey)`: one live client per SDK key in the
 * Statsig global registry. Jest teardown calls `shutdown()` but does not unregister the key.
 *
 * Do **not** call `StatsigClient.instance(sdkKey)` when the key is missing — the SDK creates a
 * default client without our `preventAllNetworkTraffic` / user options instead of throwing.
 */
function getOrCreateBootstrappedStatsigClientInstance(
  StatsigCtor: ReturnType<typeof getBootstrapStatsigClientConstructor>,
  instanceKey: string,
  user: StatsigUser,
  clientOptions: {
    disableLogging: boolean
    networkConfig: Record<string, unknown>
    environment: { tier: 'development' }
    overrideAdapter?: LocalOverrideAdapterWrapper
  },
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  const existing = _getInstance(instanceKey)
  if (existing != null) {
    return existing as InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>>
  }

  return new StatsigCtor(instanceKey, user, clientOptions)
}

/**
 * Bootstrap from explicit gate map (Jest / Storybook fixtures).
 */
export function createBootstrappedStatsigClientFromGateValues(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  options: CreateBootstrappedStatsigClientOptions = {},
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  const { enableStatsigEventLogging, sdkKeyPrefix } = resolveBootstrappedClientOptions(options)
  const experimentValues = options.experimentValues ?? {}
  const instanceKey = buildBootstrappedStatsigInstanceKey(
    sdkKeyPrefix,
    user,
    gateValues,
    enableStatsigEventLogging,
    experimentValues,
  )
  const bootstrapJson = buildStatsigBootstrapJson(user, gateValues, experimentValues)
  return createBootstrappedStatsigClient(instanceKey, user, bootstrapJson, options)
}

/**
 * Bootstrap from local backend `POST …/initialize` payload (runtime local fork).
 */
export function createBootstrappedStatsigClientFromInitializeResponse(
  user: StatsigUser,
  initializeResponse: StatsigInitializePayload,
  options: CreateBootstrappedStatsigClientOptions = {},
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  const { enableStatsigEventLogging, sdkKeyPrefix } = resolveBootstrappedClientOptions(options)
  const gateValues = gateValuesFromInitializePayload(initializeResponse)
  const instanceKey = buildBootstrappedStatsigInstanceKey(
    sdkKeyPrefix,
    user,
    gateValues,
    enableStatsigEventLogging,
  )
  const bootstrapJson = serializeStatsigInitializeBootstrapJson(user, initializeResponse)
  return createBootstrappedStatsigClient(instanceKey, user, bootstrapJson, options)
}

/** Jest alias — same implementation, fixed {@link JEST_STATSIG_SDK_KEY} prefix. */
export function createJestBootstrappedStatsigClient(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  options: Omit<CreateBootstrappedStatsigClientOptions, 'sdkKeyPrefix'> = {},
): InstanceType<ReturnType<typeof getBootstrapStatsigClientConstructor>> {
  return createBootstrappedStatsigClientFromGateValues(user, gateValues, {
    ...options,
    sdkKeyPrefix: JEST_STATSIG_SDK_KEY,
  })
}

/** Removes one cached client (e.g. when replacing primed override). */
export async function shutdownBootstrappedStatsigClientForConfig(
  sdkKeyPrefix: string,
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  enableStatsigEventLogging = false,
  experimentValues: Record<string, Record<string, unknown>> = {},
): Promise<void> {
  const instanceKey = buildBootstrappedStatsigInstanceKey(
    sdkKeyPrefix,
    user,
    gateValues,
    enableStatsigEventLogging,
    experimentValues,
  )
  const cached = getCachedBootstrappedStatsigClient(instanceKey)
  if (!cached) {
    return
  }
  try {
    await cached.shutdown()
  } catch {
    // ignore shutdown errors during Jest teardown
  }
  deleteCachedBootstrappedStatsigClient(instanceKey)
}

/** Jest alias for {@link shutdownBootstrappedStatsigClientForConfig}. */
export async function shutdownJestBootstrappedStatsigClientForConfig(
  user: StatsigUser,
  gateValues: Record<string, boolean>,
  enableStatsigEventLogging = false,
  experimentValues: Record<string, Record<string, unknown>> = {},
): Promise<void> {
  return shutdownBootstrappedStatsigClientForConfig(
    JEST_STATSIG_SDK_KEY,
    user,
    gateValues,
    enableStatsigEventLogging,
    experimentValues,
  )
}
