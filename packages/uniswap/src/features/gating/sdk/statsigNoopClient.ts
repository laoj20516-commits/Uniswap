/**
 * Minimal Statsig client stand-ins when no SDK key is configured (e.g. Jest / `isUnitTestRuntime()`).
 * Shared by {@link ./statsig.ts} and {@link ./statsig.native.ts} so RN does not call
 * `StatsigClientRN.instance` in server-style test environments (avoids `Log.warn` spam).
 */
const noopDynamicConfig = {
  get: <_K, V>(_key: _K, defaultValue: V): V => defaultValue,
  /** Some call sites read `.value` directly (e.g. gas strategies). */
  value: { strategies: [] } as { strategies: unknown[] },
}

const noopExperiment = {
  get: <_P, V>(_param: _P, defaultValue: V): V => defaultValue,
  groupName: null as string | null,
}

const noopLayer = {
  get: <_P, V>(_param: _P, defaultValue: V): V => defaultValue,
}

export function createStatsigNoopClient<T = unknown>(): T {
  return new Proxy({} as object, {
    get(_target, prop) {
      if (prop === 'checkGate' || prop === 'getGateValue') {
        return () => false
      }
      if (prop === 'getDynamicConfig') {
        return () => noopDynamicConfig
      }
      if (prop === 'getExperiment') {
        return () => noopExperiment
      }
      if (prop === 'getLayer') {
        return () => noopLayer
      }
      return () => undefined
    },
  }) as T
}
