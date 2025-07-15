import { StatsigClient } from '@statsig/react-bindings';
import { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper';

// Re‑export core bindings so downstream imports stay unchanged
export {
  StatsigClient,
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

/* -------------------------------------------------------------------------- */
/*  Resolve API key                                                           */
/* -------------------------------------------------------------------------- */
const statsigApiKey =
  process.env.NODE_ENV === 'test'
    ? 'dummy-test-key'
    : process.env.REACT_APP_STATSIG_API_KEY ?? process.env.STATSIG_API_KEY;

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

function createNoop<T = any>(): T {
  return new Proxy(
    {},
    {
      get: () => () => undefined,
    },
  ) as T;
}

/* -------------------------------------------------------------------------- */
/*  Public factory functions                                                  */
/* -------------------------------------------------------------------------- */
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
  if (!statsigApiKey) {
    return createNoop<StatsigClient>();
  }

  if (!statsigClientInstance) {
    statsigClientInstance = StatsigClient.instance(statsigApiKey);
  }
  return statsigClientInstance;
};
