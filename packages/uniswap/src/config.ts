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
  ONESIGNAL_APP_ID,
  QUICKNODE_ENDPOINT_NAME,
  QUICKNODE_ENDPOINT_TOKEN,
  SCANTASTIC_API_URL_OVERRIDE,
  STATSIG_API_KEY,
  STATSIG_PROXY_URL_OVERRIDE,
  TRADING_API_KEY,
  TRADING_API_URL_OVERRIDE,
  UNISWAP_API_KEY,
  UNITAGS_API_URL_OVERRIDE,
  WALLETCONNECT_PROJECT_ID,
  WALLETCONNECT_PROJECT_ID_BETA,
  WALLETCONNECT_PROJECT_ID_DEV,
} from 'react-native-dotenv'
import { isNonJestDev } from 'utilities/src/environment/constants'
import { resolveStatsigApiKeyFromInputs } from 'uniswap/src/features/gating/statsigLocalResolution'
import {
  getDocumentHostname,
  resolveBackendAffixedPath as resolveBackendAffixedPathFromEnv,
} from 'uniswap/src/utils/backendAffixedPath'

/** 见 {@link resolveBackendAffixedPathFromEnv}；绑定 env + document hostname。 */
function resolveBackendAffixedPath(path: string): string {
  const raw = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
  return resolveBackendAffixedPathFromEnv(path, raw, getDocumentHostname())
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

export interface Config {
  alchemyApiKey: string
  amplitudeProxyUrlOverride: string
  apiBaseUrlOverride: string
  apiBaseUrlV2Override: string
  appsflyerApiKey: string
  appsflyerAppId: string
  datadogClientToken: string
  datadogProjectId: string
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
  amplitudeProxyUrlOverride: (() => {
    const explicit = process.env.AMPLITUDE_PROXY_URL_OVERRIDE || AMPLITUDE_PROXY_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/v1/amplitude-proxy')
  })(),
  apiBaseUrlOverride: (() => {
    const explicit = process.env.API_BASE_URL_OVERRIDE || API_BASE_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/api')
  })(),
  apiBaseUrlV2Override: (() => {
    const explicit = process.env.API_BASE_URL_V2_OVERRIDE || API_BASE_URL_V2_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/api/v2')
  })(),
  appsflyerApiKey: process.env.APPSFLYER_API_KEY || APPSFLYER_API_KEY,
  appsflyerAppId: process.env.APPSFLYER_APP_ID || APPSFLYER_APP_ID,
  datadogClientToken:
    process.env.REACT_APP_DATADOG_CLIENT_TOKEN || process.env.DATADOG_CLIENT_TOKEN || DATADOG_CLIENT_TOKEN,
  datadogProjectId: process.env.REACT_APP_DATADOG_PROJECT_ID || process.env.DATADOG_PROJECT_ID || DATADOG_PROJECT_ID,
  dataApiServiceUrlOverride: (() => {
    const explicit =
      process.env.REACT_APP_DATA_API_URL_OVERRIDE ||
      process.env.DATA_API_URL_OVERRIDE ||
      DATA_API_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/v2/data.v1.DataApiService')
  })(),
  isE2ETest: process.env.IS_E2E_TEST?.toLowerCase() === 'true' || IS_E2E_TEST?.toLowerCase() === 'true',
  forApiUrlOverride: (() => {
    const explicit = process.env.FOR_API_URL_OVERRIDE || FOR_API_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/api/for')
  })(),
  graphqlUrlOverride: (() => {
    const explicit =
      process.env.REACT_APP_GRAPHQL_URL_OVERRIDE ||
      process.env.GRAPHQL_URL_OVERRIDE ||
      GRAPHQL_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/v1/graphql')
  })(),
  requestOriginOverride:
    process.env.REACT_APP_APP_ORIGIN_OVERRIDE ||
    process.env.REACT_APP_FRONTEND_URL ||
    '',
  infuraKey: process.env.REACT_APP_INFURA_KEY || INFURA_KEY,
  includePrototypeFeatures: process.env.INCLUDE_PROTOTYPE_FEATURES || INCLUDE_PROTOTYPE_FEATURES,
  onesignalAppId: process.env.ONESIGNAL_APP_ID || ONESIGNAL_APP_ID,
  quicknodeEndpointName: (() => {
    const explicit =
      process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME ||
      process.env.QUICKNODE_ENDPOINT_NAME ||
      QUICKNODE_ENDPOINT_NAME
    if (explicit) return explicit
    const base = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    return base ? '' : QUICKNODE_ENDPOINT_NAME
  })(),
  quicknodeEndpointToken: (() => {
    const explicit =
      process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN ||
      process.env.QUICKNODE_ENDPOINT_TOKEN ||
      QUICKNODE_ENDPOINT_TOKEN
    if (explicit) return explicit
    const base = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    return base ? '' : QUICKNODE_ENDPOINT_TOKEN
  })(),
  scantasticApiUrlOverride: (() => {
    const explicit = process.env.SCANTASTIC_API_URL_OVERRIDE || SCANTASTIC_API_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/v2/scantastic')
  })(),
  statsigApiKey: (() => {
    const explicit =
      process.env.REACT_APP_STATSIG_API_KEY || process.env.STATSIG_API_KEY || STATSIG_API_KEY || ''
    return resolveStatsigApiKeyFromInputs({
      explicitApiKey: explicit,
      proxyOverride: process.env.STATSIG_PROXY_URL_OVERRIDE || STATSIG_PROXY_URL_OVERRIDE || '',
      backendBase: process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || '',
    })
  })(),
  statsigProxyUrlOverride: (() => {
    const explicit = process.env.STATSIG_PROXY_URL_OVERRIDE || STATSIG_PROXY_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/v1/statsig-proxy')
  })(),
  tradingApiKey: process.env.REACT_APP_TRADING_API_KEY || process.env.TRADING_API_KEY || TRADING_API_KEY,
  tradingApiUrlOverride: (() => {
    const explicit =
      process.env.REACT_APP_TRADING_API_URL_OVERRIDE ||
      process.env.TRADING_API_URL_OVERRIDE ||
      TRADING_API_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/api/trading')
  })(),
  tradingApiWebTestEnv: process.env.REACT_APP_TRADING_API_TEST_ENV || '',
  uniswapApiKey: process.env.UNISWAP_API_KEY || UNISWAP_API_KEY,
  // WALL-6592: Load from config/backend; override via REACT_APP_UNISWAP_DELEGATION_ADDRESS or UNISWAP_DELEGATION_ADDRESS
  uniswapDelegationAddress:
    process.env.REACT_APP_UNISWAP_DELEGATION_ADDRESS ||
    process.env.UNISWAP_DELEGATION_ADDRESS ||
    '0x227380efd3392EC33cf148Ade5e0a89D33121814',
  unitagsApiUrlOverride: (() => {
    const explicit = process.env.UNITAGS_API_URL_OVERRIDE || UNITAGS_API_URL_OVERRIDE
    if (explicit) return explicit
    return resolveBackendAffixedPath('/api/unitags')
  })(),
  walletConnectProjectId: (() => {
    const explicit =
      process.env.REACT_APP_WALLET_CONNECT_PROJECT_ID || process.env.WALLETCONNECT_PROJECT_ID
    if (explicit) return explicit
    const base =
      process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL || ''
    if (base) return process.env.WALLETCONNECT_PROJECT_ID_DEV || WALLETCONNECT_PROJECT_ID_DEV
    return WALLETCONNECT_PROJECT_ID
  })(),
  walletConnectProjectIdBeta: process.env.WALLETCONNECT_PROJECT_ID_BETA || WALLETCONNECT_PROJECT_ID_BETA,
  walletConnectProjectIdDev: process.env.WALLETCONNECT_PROJECT_ID_DEV || WALLETCONNECT_PROJECT_ID_DEV,
}

export const config = Object.freeze(_config)

if (isNonJestDev) {
  // 输出调试信息，确认环境变量注入
  // console.debug('Using app config:', config)
  // console.debug('REACT_APP_ALCHEMY_KEY:', process.env.REACT_APP_ALCHEMY_KEY)
}
