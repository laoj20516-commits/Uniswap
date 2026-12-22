import { _getStorageKey } from '@statsig/client-core';
import { StatsigClient } from '@statsig/react-bindings';
import { isUnitTestRuntime } from 'utilities/src/environment/unitTestRuntime';
import { config } from 'uniswap/src/config';
import { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper';
import { getStatsigClientUnitTestOverride } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore';

// Re‑export core bindings so downstream imports stay unchanged
export {
  StatsigClient,
} from '@statsig/react-bindings';

export type {
  StatsigOptions,
  StatsigUser,
  StorageProvider,
  TypedReturn,
} from '@statsig/react-bindings';

export {
  StatsigContext,
  StatsigProvider,
  Storage,
  useClientAsyncInit,
  useDynamicConfig,
  useExperiment,
  useFeatureGate,
  useGateValue,
  useLayer,
  useStatsigClient,
  useStatsigUser,
} from '@statsig/react-bindings';

export { setStatsigClientForUnitTests } from 'uniswap/src/features/gating/sdk/statsigUnitTestClientStore';

/* -------------------------------------------------------------------------- */
/*  Resolve API key (与 config.statsigApiKey 一致，含本地代理自动配置)       */
/* -------------------------------------------------------------------------- */
// Do not use a placeholder key in Jest: `StatsigClient.instance(key)` still warns when
// initializeAsync was never run. Empty key uses the noop client below (see getStatsigClient).
const statsigApiKey = isUnitTestRuntime() ? '' : config.statsigApiKey;

/* -------------------------------------------------------------------------- */
/*  Production guard                                                          */
/* -------------------------------------------------------------------------- */
if (!statsigApiKey && process.env.NODE_ENV === 'production') {
  throw new Error('STATSIG_API_KEY is not set (production build)');
}

/* -------------------------------------------------------------------------- */
/*  Internal singletons & helpers                                             */
/* -------------------------------------------------------------------------- */
let overrideAdapterInstance: LocalOverrideAdapterWrapper | undefined;
let statsigClientInstance: StatsigClient | undefined;

/** Minimal stand-ins so `getDynamicConfigValue` / gas helpers do not throw when Statsig is off (e.g. Jest). */
const noopDynamicConfig = {
  get: <_K, V>(_key: _K, defaultValue: V): V => defaultValue,
  /** Some call sites read `.value` directly (e.g. gas strategies). */
  value: { strategies: [] } as { strategies: unknown[] },
};

const noopExperiment = {
  get: <_P, V>(_param: _P, defaultValue: V): V => defaultValue,
  groupName: null as string | null,
};

const noopLayer = {
  get: <_P, V>(_param: _P, defaultValue: V): V => defaultValue,
};

function createNoop<T = unknown>(): T {
  return new Proxy(
    {} as object,
    {
      get(_target, prop) {
        if (prop === 'checkGate' || prop === 'getGateValue') {
          return () => false;
        }
        if (prop === 'getDynamicConfig') {
          return () => noopDynamicConfig;
        }
        if (prop === 'getExperiment') {
          return () => noopExperiment;
        }
        if (prop === 'getLayer') {
          return () => noopLayer;
        }
        return () => undefined;
      },
    },
  ) as T;
}

/* -------------------------------------------------------------------------- */
/*  Public factory functions                                                  */
/* -------------------------------------------------------------------------- */
/** Same key as `@statsig/js-local-overrides` LocalOverrideAdapter (for `storage` event filtering). */
export function getStatsigLocalOverridesStorageKey(): string | null {
  if (!statsigApiKey) {
    return null;
  }
  return `statsig.local-overrides.${_getStorageKey(statsigApiKey)}`;
}

export const getOverrideAdapter = (): LocalOverrideAdapterWrapper => {
  if (!statsigApiKey) {
    // 完全禁用警告，所有环境都静默处理
    return createNoop<LocalOverrideAdapterWrapper>();
  }

  if (!overrideAdapterInstance) {
    overrideAdapterInstance = new LocalOverrideAdapterWrapper(statsigApiKey);
  }
  return overrideAdapterInstance;
};

export const getStatsigClient = (): StatsigClient => {
  const unitTestOverride = getStatsigClientUnitTestOverride();
  if (unitTestOverride) {
    return unitTestOverride;
  }
  if (!statsigApiKey) {
    return createNoop<StatsigClient>();
  }

  if (!statsigClientInstance) {
    statsigClientInstance = StatsigClient.instance(statsigApiKey);
  }
  return statsigClientInstance;
};
