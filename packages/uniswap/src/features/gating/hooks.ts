import { StatsigClientEventCallback, StatsigLoadingStatus } from '@statsig/client-core'
import { useContext, useEffect, useMemo, useState } from 'react'
import { DynamicConfigKeys } from 'uniswap/src/features/gating/configs'
import { ExperimentProperties, Experiments } from 'uniswap/src/features/gating/experiments'
import { FeatureFlags, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import {
  StatsigContext,
  TypedReturn,
  getStatsigClient,
  useDynamicConfig,
  useExperiment,
  useFeatureGate,
  useGateValue,
  useLayer,
} from 'uniswap/src/features/gating/sdk/statsig'
import {
  hasRealStatsigProviderClient,
  isNonNoopStatsigProviderClient,
} from 'uniswap/src/features/gating/statsigProviderClient'
import { isTestEnv } from 'utilities/src/environment'
import { getLogger } from 'utilities/src/logger/logger'

/**
 * Statsig react bindings log when evaluation hooks run against `NoopEvaluationsClient` (no mounted
 * `StatsigProvider`). Pre-provider / Jest callers use imperative `getStatsigClient()` until the real
 * wrapper mounts — SDK hooks are intentionally skipped when `hasRealStatsigProviderClient` is false.
 */
/* eslint-disable react-hooks/rules-of-hooks -- guarded Statsig SDK hooks; see statsigProviderClient.ts */

/** Options for Statsig hooks / `get*` that support `disableExposureLog` (gates, experiments, configs, layers). */
export type FeatureGateHookOptions = { disableExposureLog?: boolean }

/**
 * In Jest / test env, default `disableExposureLog: true` so Statsig does not enqueue exposures for
 * gates, experiments, dynamic configs, or layers (avoids EventLogger quick-flush timers and TLS noise).
 * Pass `{ disableExposureLog: false }` to opt into exposure logging when testing the Statsig pipeline
 * (with nock/stubs).
 */
export function mergeGateExposureOptions(
  options?: FeatureGateHookOptions,
): FeatureGateHookOptions | undefined {
  if (!isTestEnv()) {
    return options
  }
  if (options?.disableExposureLog === false) {
    return options
  }
  return { ...options, disableExposureLog: true }
}

function checkGateWithoutProvider(name: string, options?: FeatureGateHookOptions): boolean {
  try {
    return getStatsigClient().checkGate(name, mergeGateExposureOptions(options))
  } catch (error) {
    getLogger().debug(
      'gating/hooks.ts',
      'checkGateWithoutProvider',
      `Error checking gate '${name}':`,
      error,
    )
    return false
  }
}

function useHasRealStatsigProvider(): boolean {
  const ctx = useContext(StatsigContext)
  return hasRealStatsigProviderClient(ctx?.client)
}

function useSafeGateValue(name: string, options?: FeatureGateHookOptions): boolean {
  const ctx = useContext(StatsigContext)
  const useStatsigSdkHooks = isNonNoopStatsigProviderClient(ctx?.client)
  const hasReadyProvider = hasRealStatsigProviderClient(ctx?.client)
  const merged = mergeGateExposureOptions(options)

  let gateValueFromSdk = false
  if (useStatsigSdkHooks) {
    try {
      gateValueFromSdk = useGateValue(name, merged) ?? false
    } catch (error) {
      getLogger().debug(
        'gating/hooks.ts',
        'useSafeGateValue',
        `Error checking gate '${name}':`,
        error,
      )
    }
  }

  if (!useStatsigSdkHooks) {
    return checkGateWithoutProvider(name, options)
  }

  if (!hasReadyProvider) {
    return checkGateWithoutProvider(name, options)
  }

  return gateValueFromSdk
}

export function useFeatureFlag(flag: FeatureFlags, gateOptions?: FeatureGateHookOptions): boolean {
  const name = getFeatureFlagName(flag)
  return useSafeGateValue(name, gateOptions)
}

export function useFeatureFlagWithLoading(flag: FeatureFlags): {
  value: boolean
  isLoading: boolean
} {
  const hasRealProvider = useHasRealStatsigProvider()
  const { isStatsigLoading } = useStatsigClientStatus()
  const name = getFeatureFlagName(flag)
  const gateOptions = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return { value: false, isLoading: true }
  }

  const { value } = useFeatureGate(name, gateOptions)
  return { value, isLoading: isStatsigLoading }
}

export function getFeatureFlag(flag: FeatureFlags, gateOptions?: FeatureGateHookOptions): boolean {
  try {
    const name = getFeatureFlagName(flag)
    return getStatsigClient().checkGate(name, mergeGateExposureOptions(gateOptions))
  } catch (e) {
    getLogger().debug('gating/hooks.ts', 'getFeatureFlag', JSON.stringify({ e }))
    return false
  }
}

export function useFeatureFlagWithExposureLoggingDisabled(flag: FeatureFlags): boolean {
  const name = getFeatureFlagName(flag)
  return useSafeGateValue(name, { disableExposureLog: true })
}

export function getFeatureFlagWithExposureLoggingDisabled(flag: FeatureFlags): boolean {
  const name = getFeatureFlagName(flag)
  return getStatsigClient().checkGate(name, { disableExposureLog: true })
}

export function useExperimentGroupNameWithLoading(experiment: Experiments): {
  value: string | null
  isLoading: boolean
} {
  const hasRealProvider = useHasRealStatsigProvider()
  const { isStatsigLoading } = useStatsigClientStatus()
  const exposureOpts = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return { value: null, isLoading: true }
  }

  const statsigExperiment = useExperiment(experiment, exposureOpts)
  return { value: statsigExperiment.groupName, isLoading: isStatsigLoading }
}

export function useExperimentGroupName(experiment: Experiments): string | null {
  const hasRealProvider = useHasRealStatsigProvider()
  const exposureOpts = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return null
  }

  const { groupName } = useExperiment(experiment, exposureOpts)
  return groupName
}

export function useExperimentValue<
  Exp extends keyof ExperimentProperties,
  Param extends ExperimentProperties[Exp],
  ValType,
>(
  experiment: Exp,
  param: Param,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const hasRealProvider = useHasRealStatsigProvider()
  const exposureOpts = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return defaultValue
  }

  const statsigExperiment = useExperiment(experiment, exposureOpts)
  const value = statsigExperiment.get(param, defaultValue)
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function getExperimentValue<
  Exp extends keyof ExperimentProperties,
  Param extends ExperimentProperties[Exp],
  ValType,
>(
  experiment: Exp,
  param: Param,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const statsigExperiment = getStatsigClient().getExperiment(experiment, mergeGateExposureOptions())
  const value = statsigExperiment.get(param, defaultValue)
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function useExperimentValueWithExposureLoggingDisabled<
  Exp extends keyof ExperimentProperties,
  Param extends ExperimentProperties[Exp],
  ValType,
>(
  experiment: Exp,
  param: Param,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const hasRealProvider = useHasRealStatsigProvider()
  const exposureOpts = useMemo(() => mergeGateExposureOptions({ disableExposureLog: true }), [])

  if (!hasRealProvider) {
    return defaultValue
  }

  const statsigExperiment = useExperiment(experiment, exposureOpts)
  const value = statsigExperiment.get(param, defaultValue)
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function useDynamicConfigValue<
  Conf extends keyof DynamicConfigKeys,
  Key extends DynamicConfigKeys[Conf],
  ValType,
>(
  config: Conf,
  key: Key,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const hasRealProvider = useHasRealStatsigProvider()
  const exposureOpts = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return defaultValue
  }

  const dynamicConfig = useDynamicConfig(config, exposureOpts)
  const value = dynamicConfig.get(key, defaultValue)
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function getDynamicConfigValue<
  Conf extends keyof DynamicConfigKeys,
  Key extends DynamicConfigKeys[Conf],
  ValType,
>(
  config: Conf,
  key: Key,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const dynamicConfig = getStatsigClient().getDynamicConfig(config, mergeGateExposureOptions())
  const value = dynamicConfig.get(key, defaultValue)
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function getExperimentValueFromLayer<
  Layer extends string,
  Exp extends keyof ExperimentProperties,
  ValType,
>(
  layerName: Layer,
  param: ExperimentProperties[Exp],
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const layer = getStatsigClient().getLayer(layerName, mergeGateExposureOptions())
  const value = layer.get(param, defaultValue)
  // we directly get param from layer; these are spread from experiments
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function useExperimentValueFromLayer<
  Layer extends string,
  Exp extends keyof ExperimentProperties,
  ValType,
>(
  layerName: Layer,
  param: ExperimentProperties[Exp],
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const hasRealProvider = useHasRealStatsigProvider()
  const exposureOpts = useMemo(() => mergeGateExposureOptions(undefined), [])

  if (!hasRealProvider) {
    return defaultValue
  }

  const layer = useLayer(layerName, exposureOpts)
  const value = layer.get(param, defaultValue)
  // we directly get param from layer; these are spread from experiments
  return checkTypeGuard(value, defaultValue, customTypeGuard)
}

export function checkTypeGuard<ValType>(
  value: TypedReturn<ValType>,
  defaultValue: ValType,
  customTypeGuard?: (x: unknown) => x is ValType,
): ValType {
  const isOfDefaultValueType = (val: unknown): val is ValType => typeof val === typeof defaultValue

  if (customTypeGuard?.(value) || isOfDefaultValueType(value)) {
    return value
  } else {
    return defaultValue
  }
}

const UNINITIALIZED_STATSIG_STATUS = {
  isStatsigLoading: true,
  isStatsigReady: false,
  isStatsigUninitialized: true,
} as const

export function useStatsigClientStatus(): {
  isStatsigLoading: boolean
  isStatsigReady: boolean
  isStatsigUninitialized: boolean
} {
  const ctx = useContext(StatsigContext)
  const hasRealProvider = hasRealStatsigProviderClient(ctx?.client)
  const client = hasRealProvider ? ctx?.client : undefined
  const [statsigStatus, setStatsigStatus] = useState<StatsigLoadingStatus>(
    client?.loadingStatus ?? 'Uninitialized',
  )

  useEffect(() => {
    if (!client) {
      return undefined
    }
    setStatsigStatus(client.loadingStatus)
    const handler: StatsigClientEventCallback<'values_updated'> = (event) => {
      setStatsigStatus(event.status)
    }
    client.on('values_updated', handler)
    return (): void => {
      client.off('values_updated', handler)
    }
  }, [client])

  return useMemo(() => {
    if (!hasRealProvider) {
      return UNINITIALIZED_STATSIG_STATUS
    }
    return {
      isStatsigLoading: statsigStatus === 'Loading',
      isStatsigReady: statsigStatus === 'Ready',
      isStatsigUninitialized: statsigStatus === 'Uninitialized',
    }
  }, [hasRealProvider, statsigStatus])
}
