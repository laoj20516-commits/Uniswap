// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import {
  AMPLITUDE_PROXY_URL_OVERRIDE,
  API_BASE_URL_OVERRIDE,
  API_BASE_URL_V2_OVERRIDE,
  APPSFLYER_API_KEY,
  APPSFLYER_APP_ID,
  DATADOG_CLIENT_TOKEN,
  DATADOG_PROJECT_ID,
  DATA_API_URL_OVERRIDE,
  FOR_API_URL_OVERRIDE,
  GRAPHQL_URL_OVERRIDE,
  INCLUDE_PROTOTYPE_FEATURES,
  INFURA_KEY,
  IS_E2E_TEST,
  LOCAL_DATADOG,
  ONESIGNAL_APP_ID,
  QUICKNODE_ENDPOINT_NAME,
  QUICKNODE_ENDPOINT_TOKEN,
  SCANTASTIC_API_URL_OVERRIDE,
  STATSIG_API_KEY,
  STATSIG_PROXY_URL_OVERRIDE,
  TRADING_API_KEY,
  TRADING_API_URL_OVERRIDE,
  UNISWAP_API_KEY,
  UNISWAP_DELEGATION_ADDRESS,
  UNITAGS_API_URL_OVERRIDE,
  WALLETCONNECT_PROJECT_ID,
  WALLETCONNECT_PROJECT_ID_BETA,
  WALLETCONNECT_PROJECT_ID_DEV,
} from 'react-native-dotenv'
import { resolveStatsigApiKeyFromInputs } from 'uniswap/src/features/gating/statsigLocalResolution'
import {
  coerceLoopbackBackendUrlToSameOriginPath,
  getDocumentHostname,
  getDocumentProtocol,
  resolveBackendAffixedPath as resolveBackendAffixedPathFromEnv,
} from 'uniswap/src/utils/backendAffixedPath'
import { getGraphqlHttpMountPath } from 'uniswap/src/utils/graphqlHttpPath'
import { isNonJestDev } from 'utilities/src/environment/constants'
import { markLocalDatadogObservabilityFromApp } from 'utilities/src/logger/datadog/isLocalDatadog'

/**
 * Hoist react-native-dotenv imports: Babel replaces these RHS identifiers with literals from
 * `.env.defaults`. Under Jest with coverage, references inside object-literal IIFEs can be left
 * untransformed after the import is removed → `ReferenceError: DATA_API_URL_OVERRIDE is not defined`.
 * Module-level aliases keep a single transform site per binding.
 */
const dotenvAmplitudeProxyUrlOverride = AMPLITUDE_PROXY_URL_OVERRIDE
const dotenvApiBaseUrlOverride = API_BASE_URL_OVERRIDE
const dotenvApiBaseUrlV2Override = API_BASE_URL_V2_OVERRIDE
const dotenvAppsflyerApiKey = APPSFLYER_API_KEY
const dotenvAppsflyerAppId = APPSFLYER_APP_ID
const dotenvDatadogClientToken = DATADOG_CLIENT_TOKEN
const dotenvDatadogProjectId = DATADOG_PROJECT_ID
const dotenvDataApiUrlOverride = DATA_API_URL_OVERRIDE
const dotenvForApiUrlOverride = FOR_API_URL_OVERRIDE
const dotenvGraphqlUrlOverride = GRAPHQL_URL_OVERRIDE
const dotenvIncludePrototypeFeatures = INCLUDE_PROTOTYPE_FEATURES
const dotenvInfuraKey = INFURA_KEY
const dotenvIsE2eTest = IS_E2E_TEST
const dotenvLocalDatadog = LOCAL_DATADOG
const dotenvOnesignalAppId = ONESIGNAL_APP_ID
const dotenvQuicknodeEndpointName = QUICKNODE_ENDPOINT_NAME
const dotenvQuicknodeEndpointToken = QUICKNODE_ENDPOINT_TOKEN
const dotenvScantasticApiUrlOverride = SCANTASTIC_API_URL_OVERRIDE
const dotenvStatsigApiKey = STATSIG_API_KEY
const dotenvStatsigProxyUrlOverride = STATSIG_PROXY_URL_OVERRIDE
const dotenvTradingApiKey = TRADING_API_KEY
const dotenvTradingApiUrlOverride = TRADING_API_URL_OVERRIDE
const dotenvUniswapApiKey = UNISWAP_API_KEY
const dotenvUniswapDelegationAddress = UNISWAP_DELEGATION_ADDRESS
const dotenvUnitagsApiUrlOverride = UNITAGS_API_URL_OVERRIDE
const dotenvWalletconnectProjectId = WALLETCONNECT_PROJECT_ID
const dotenvWalletconnectProjectIdBeta = WALLETCONNECT_PROJECT_ID_BETA
const dotenvWalletconnectProjectIdDev = WALLETCONNECT_PROJECT_ID_DEV

/** 见 {@link resolveBackendAffixedPathFromEnv}；绑定 env + document hostname / protocol。 */
function resolveBackendAffixedPath(path: string): string {
  const raw = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
  return resolveBackendAffixedPathFromEnv(path, raw, getDocumentHostname(), getDocumentProtocol())
}

/**
 * Naming requirements for different environments:
 * - Web ENV vars: must have process.env.REACT_APP_<var_name>
 * - Extension ENV vars: must have process.env.<var_name>
 * - Mobile ENV vars: must have BOTH process.env.<var_name> and <var_name>
 *
 *  The CI requires web vars to have the required 'REACT_APP_' prefix. The react-dot-env library doesnt integrate with CI correctly,
 *  so we pull from github secrets directly with process.env.<var_name> for both extension and mobile. <var_name> is used for local mobile builds.
 */

/** 为 true 时：不初始化真实 Statsig 客户端、不发起 Statsig 网络请求（见 statsigBaseConfig、urls.statsigProxyUrl）。 */
const statsigExplicitlyDisabled = process.env.REACT_APP_STATSIG_DISABLED?.toLowerCase() === 'true'

export interface Config {
  alchemyApiKey: string
  amplitudeProxyUrlOverride: string
  apiBaseUrlOverride: string
  apiBaseUrlV2Override: string
  appsflyerApiKey: string
  appsflyerAppId: string
  datadogClientToken: string
  datadogProjectId: string
  /** Memory-only Datadog-shaped observability; skips real Datadog SDK init/upload when true. */
  localDatadogObservability: boolean
  /** ConnectRPC Data API 根 URL（含 service 名）；空则 urls 回退 gateway */
  dataApiServiceUrlOverride: string
  isE2ETest: boolean
  forApiUrlOverride: string
  graphqlUrlOverride: string
  /** SSR/非浏览器时 Apollo 请求的 Origin，优先从 REACT_APP_APP_ORIGIN_OVERRIDE 或 REACT_APP_FRONTEND_URL 读取 */
  requestOriginOverride: string
  includePrototypeFeatures: string
  infuraKey: string
  onesignalAppId: string
  quicknodeEndpointName: string
  quicknodeEndpointToken: string
  scantasticApiUrlOverride: string
  statsigProxyUrlOverride: string
  /** REACT_APP_STATSIG_DISABLED=true：本地/离线 Statsig，不外连 */
  statsigDisabled: boolean
  statsigApiKey: string
  tradingApiKey: string
  tradingApiUrlOverride: string
  tradingApiWebTestEnv: string
  uniswapApiKey: string
  uniswapDelegationAddress: string
  unitagsApiUrlOverride: string
  walletConnectProjectId: string
  walletConnectProjectIdBeta: string
  walletConnectProjectIdDev: string
}

/**
 * Naming requirements for different environments:
 * - Web ENV vars: must have process.env.REACT_APP_<var_name>
 * - Extension ENV vars: must have process.env.<var_name>
 * - Mobile ENV vars: must have BOTH process.env.<var_name> and <var_name>
 *
 *  The CI requires web vars to have the required 'REACT_APP_' prefix. The react-dot-env library doesnt integrate with CI correctly,
 *  so we pull from github secrets directly with process.env.<var_name> for both extension and mobile. <var_name> is used for local mobile builds.
 */

const _config: Config = {
  alchemyApiKey: process.env.REACT_APP_ALCHEMY_KEY || '',
  amplitudeProxyUrlOverride: ((): string => {
    const explicit = process.env.AMPLITUDE_PROXY_URL_OVERRIDE || dotenvAmplitudeProxyUrlOverride
    if (explicit) {
      return coerceLoopbackBackendUrlToSameOriginPath(explicit)
    }
    return resolveBackendAffixedPath('/v1/amplitude-proxy')
  })(),
  apiBaseUrlOverride: ((): string => {
    const explicit = process.env.API_BASE_URL_OVERRIDE || dotenvApiBaseUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/api')
  })(),
  apiBaseUrlV2Override: ((): string => {
    const explicit = process.env.API_BASE_URL_V2_OVERRIDE || dotenvApiBaseUrlV2Override
    if (explicit) {
      return explicit
    }
    // Official Connect base is `/v2` (gateway + setupProxy), not `/api/v2`.
    // Same-origin `/v2` keeps Playwright route stubs and CRA proxy on one closed loop.
    return resolveBackendAffixedPath('/v2')
  })(),
  appsflyerApiKey: process.env.APPSFLYER_API_KEY || dotenvAppsflyerApiKey,
  appsflyerAppId: process.env.APPSFLYER_APP_ID || dotenvAppsflyerAppId,
  datadogClientToken:
    process.env.REACT_APP_DATADOG_CLIENT_TOKEN ||
    process.env.DATADOG_CLIENT_TOKEN ||
    dotenvDatadogClientToken,
  datadogProjectId:
    process.env.REACT_APP_DATADOG_PROJECT_ID ||
    process.env.DATADOG_PROJECT_ID ||
    dotenvDatadogProjectId,
  localDatadogObservability:
    process.env.REACT_APP_LOCAL_DATADOG?.toLowerCase() === 'true' ||
    process.env.LOCAL_DATADOG?.toLowerCase() === 'true' ||
    dotenvLocalDatadog?.toLowerCase() === 'true',
  dataApiServiceUrlOverride: ((): string => {
    const explicit =
      process.env.REACT_APP_DATA_API_URL_OVERRIDE ||
      process.env.DATA_API_URL_OVERRIDE ||
      dotenvDataApiUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/v2/data.v1.DataApiService')
  })(),
  isE2ETest:
    process.env.IS_E2E_TEST?.toLowerCase() === 'true' || dotenvIsE2eTest?.toLowerCase() === 'true',
  forApiUrlOverride: ((): string => {
    const explicit = process.env.FOR_API_URL_OVERRIDE || dotenvForApiUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/api/for')
  })(),
  graphqlUrlOverride: ((): string => {
    const explicit =
      process.env.REACT_APP_GRAPHQL_URL_OVERRIDE ||
      process.env.GRAPHQL_URL_OVERRIDE ||
      dotenvGraphqlUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath(getGraphqlHttpMountPath())
  })(),
  requestOriginOverride:
    process.env.REACT_APP_APP_ORIGIN_OVERRIDE || process.env.REACT_APP_FRONTEND_URL || '',
  infuraKey: process.env.REACT_APP_INFURA_KEY || dotenvInfuraKey,
  includePrototypeFeatures:
    process.env.INCLUDE_PROTOTYPE_FEATURES || dotenvIncludePrototypeFeatures,
  onesignalAppId: process.env.ONESIGNAL_APP_ID || dotenvOnesignalAppId,
  quicknodeEndpointName: ((): string => {
    const explicit =
      process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME ||
      process.env.QUICKNODE_ENDPOINT_NAME ||
      dotenvQuicknodeEndpointName
    if (explicit) {
      return explicit
    }
    const base = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    return base ? '' : dotenvQuicknodeEndpointName
  })(),
  quicknodeEndpointToken: ((): string => {
    const explicit =
      process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN ||
      process.env.QUICKNODE_ENDPOINT_TOKEN ||
      dotenvQuicknodeEndpointToken
    if (explicit) {
      return explicit
    }
    const base = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    return base ? '' : dotenvQuicknodeEndpointToken
  })(),
  scantasticApiUrlOverride: ((): string => {
    const explicit = process.env.SCANTASTIC_API_URL_OVERRIDE || dotenvScantasticApiUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/v2/scantastic')
  })(),
  statsigDisabled: statsigExplicitlyDisabled,
  statsigApiKey: ((): string => {
    if (statsigExplicitlyDisabled) {
      return ''
    }
    const explicit =
      process.env.REACT_APP_STATSIG_API_KEY ||
      process.env.STATSIG_API_KEY ||
      dotenvStatsigApiKey ||
      ''
    return resolveStatsigApiKeyFromInputs({
      explicitApiKey: explicit,
      proxyOverride: process.env.STATSIG_PROXY_URL_OVERRIDE || dotenvStatsigProxyUrlOverride || '',
      backendBase: process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || '',
    })
  })(),
  statsigProxyUrlOverride: ((): string => {
    if (statsigExplicitlyDisabled) {
      return ''
    }
    const explicit = process.env.STATSIG_PROXY_URL_OVERRIDE || dotenvStatsigProxyUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/v1/statsig-proxy')
  })(),
  tradingApiKey:
    process.env.REACT_APP_TRADING_API_KEY || process.env.TRADING_API_KEY || dotenvTradingApiKey,
  tradingApiUrlOverride: ((): string => {
    const explicit =
      process.env.REACT_APP_TRADING_API_URL_OVERRIDE ||
      process.env.TRADING_API_URL_OVERRIDE ||
      dotenvTradingApiUrlOverride
    if (explicit) {
      return explicit
    }
    return resolveBackendAffixedPath('/api/trading')
  })(),
  tradingApiWebTestEnv: process.env.REACT_APP_TRADING_API_TEST_ENV || '',
  uniswapApiKey: process.env.UNISWAP_API_KEY || dotenvUniswapApiKey,
  // WALL-6592 official Trading API latestDelegationAddress — from env / .env.defaults only (no TS hardcode)
  uniswapDelegationAddress:
    process.env.REACT_APP_UNISWAP_DELEGATION_ADDRESS ||
    process.env.UNISWAP_DELEGATION_ADDRESS ||
    dotenvUniswapDelegationAddress ||
    '',
  unitagsApiUrlOverride: ((): string => {
    const explicit =
      process.env.REACT_APP_UNITAGS_API_URL_OVERRIDE ||
      process.env.UNITAGS_API_URL_OVERRIDE ||
      dotenvUnitagsApiUrlOverride
    if (explicit) {
      // Same-origin `/api/unitags` under local CRA — Helmet CSP default-src 'self'
      // blocks Cloudflare / cross-port 127.0.0.1 (amplitude override uses the same coerce).
      return coerceLoopbackBackendUrlToSameOriginPath(explicit)
    }
    return resolveBackendAffixedPath('/api/unitags')
  })(),
  walletConnectProjectId: ((): string => {
    const explicit =
      process.env.REACT_APP_WALLET_CONNECT_PROJECT_ID || process.env.WALLETCONNECT_PROJECT_ID
    if (explicit) {
      return explicit
    }
    const base = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    if (base) {
      return process.env.WALLETCONNECT_PROJECT_ID_DEV || dotenvWalletconnectProjectIdDev
    }
    return dotenvWalletconnectProjectId
  })(),
  walletConnectProjectIdBeta:
    process.env.WALLETCONNECT_PROJECT_ID_BETA || dotenvWalletconnectProjectIdBeta,
  walletConnectProjectIdDev:
    process.env.WALLETCONNECT_PROJECT_ID_DEV || dotenvWalletconnectProjectIdDev,
}

markLocalDatadogObservabilityFromApp(_config.localDatadogObservability)

export const config = Object.freeze(_config)

if (isNonJestDev) {
  // 输出调试信息，确认环境变量注入
  // console.debug('Using app config:', config)
  // console.debug('REACT_APP_ALCHEMY_KEY:', process.env.REACT_APP_ALCHEMY_KEY)
}
