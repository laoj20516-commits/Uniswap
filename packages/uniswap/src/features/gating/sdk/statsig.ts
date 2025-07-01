import { StatsigClient } from '@statsig/react-bindings'
import { LocalOverrideAdapterWrapper } from 'uniswap/src/features/gating/LocalOverrideAdapterWrapper'

export { StatsigClient, StatsigOptions, StatsigUser, StorageProvider, TypedReturn } from '@statsig/react-bindings'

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
} from '@statsig/react-bindings'

// ⬇️ 读取一个布尔环境变量来决定是否启用
const STATSIG_DISABLED =
  process.env.REACT_APP_STATSIG_DISABLED === 'true' ||
  process.env.NODE_ENV === 'production'; // 生产环境默认禁用

let getOverrideAdapter: () => LocalOverrideAdapterWrapper;
let getStatsigClient: () => StatsigClient;

if (STATSIG_DISABLED) {
  // 🚫 直接导出一个"假"对象，接口随用随补
  const dummy: Partial<StatsigClient> = {
    logEvent: () => {},
    checkGate: () => false,
    getExperiment: (name: string) => ({
      name,
      ruleID: '',
      details: { reason: 'DISABLED' },
      value: {},
      groupName: null,
      __evaluation: null,
      get: () => ({}) as any
    }),
    getDynamicConfig: (name: string) => ({
      name,
      ruleID: '',
      details: { reason: 'DISABLED' },
      value: {},
      groupName: null,
      __evaluation: null,
      get: () => ({}) as any
    }),
    getContext: () => ({
      sdkKey: '',
      options: {} as any,
      errorBoundary: {} as any,
      session: {} as any,
      stableID: '',
      values: null,
      user: {} as any
    }),
  };

  // 创建假的重写适配器
  const dummyOverrideAdapter = {
    getOverrides: () => ({}),
    setOverride: () => {},
    removeOverride: () => {},
    refreshStatsig: () => {},
    overrideGate: () => {},
    overrideDynamicConfig: () => {},
    removeDynamicConfigOverride: () => {},
    removeGateOverride: () => {},
    getGateOverride: () => null,
    getDynamicConfigOverride: () => null,
    getExperimentOverride: () => null,
    overrideExperiment: () => {},
    removeExperimentOverride: () => {},
    getLayerOverride: () => null,
    overrideLayer: () => {},
    removeLayerOverride: () => {},
    clearAllOverrides: () => {},
    getAllOverrides: () => ({}),
    removeAllOverrides: () => {},
    _overrides: {},
    _sdkKey: '',
    _getLocalOverridesStorageKey: () => '',
    _saveOverrides: () => {},
    _loadOverrides: () => {},
  } as unknown as LocalOverrideAdapterWrapper;

  getOverrideAdapter = (): LocalOverrideAdapterWrapper => dummyOverrideAdapter;
  getStatsigClient = (): StatsigClient => dummy as StatsigClient;

  console.warn('[Statsig] disabled at build-time');
} else {
  // ✅ 如果没禁用，再正常加载 SDK
// Use statsigApiKey from environment variables directly to avoid node dependency errors in cloudflare deploys
// Which happens when importing uniswap/src/config in this file
// A dummy key is used in test env b/c the wallet/mobile tests use this file instead of the statsig.native file
const statsigApiKey =
  process.env.NODE_ENV === 'test'
    ? 'dummy-test-key'
    : process.env.REACT_APP_STATSIG_API_KEY ?? process.env.STATSIG_API_KEY

if (!statsigApiKey) {
  throw new Error('STATSIG_API_KEY is not set')
}

let localOverrideAdapter: LocalOverrideAdapterWrapper

  getOverrideAdapter = (): LocalOverrideAdapterWrapper => {
  if (!localOverrideAdapter) {
    localOverrideAdapter = new LocalOverrideAdapterWrapper(statsigApiKey)
  }
  return localOverrideAdapter
}
  getStatsigClient = (): StatsigClient => StatsigClient.instance(statsigApiKey)
}

export { getOverrideAdapter, getStatsigClient }
