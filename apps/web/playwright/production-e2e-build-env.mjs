/**
 * CRA production build env for Playwright E2E (baked at compile time via DefinePlugin).
 * Parity with `start:cloud:static` + Anvil/Playwright harness flags.
 *
 * Production web deploy: browser uses same-origin relative `/api/trading`, `/v1/graphql`, …
 * Cloudflare `_middleware` (or `production-pages-static-server.mjs` in E2E) proxies to Node backend.
 * Do **not** bake absolute `http://127.0.0.1:4000/...` overrides — that diverges from the deployed bundle.
 */
import { mergeNodeOptions, stripPlaywrightNodeOptions } from './e2e-process-utils.mjs'
import { resolvePlaywrightFrontendPort } from './resolve-e2e-urls.mjs'

/**
 * @param {NodeJS.ProcessEnv} [baseEnv]
 * @returns {NodeJS.ProcessEnv}
 */
export function buildProductionE2eEnv(baseEnv = process.env) {
  const frontendPort = resolvePlaywrightFrontendPort()
  const baseURL = (baseEnv.REACT_APP_DOMAIN || baseEnv.DOMAIN || `http://localhost:${frontendPort}`).replace(
    /\/$/,
    '',
  )
  const backendPort = Number.parseInt(baseEnv.BACKEND_PORT || '4000', 10)
  const backendOrigin = `http://127.0.0.1:${backendPort}`
  const anvilPort = Number.parseInt(baseEnv.ANVIL_PORT || '8545', 10)
  const anvilMainnetRpc = `http://127.0.0.1:${anvilPort}`

  return stripPlaywrightNodeOptions({
    ...baseEnv,
    NODE_ENV: 'production',
    PLAYWRIGHT_E2E: '1',
    REACT_APP_PLAYWRIGHT_E2E: '1',
    REACT_APP_SKIP_CSP: '1',
    REACT_APP_BACKEND_BASE_URL: backendOrigin,
    BACKEND_BASE_URL: backendOrigin,
    BACKEND_ORIGIN: backendOrigin,
    REACT_APP_DOMAIN: baseURL,
    DOMAIN: baseURL,
    REACT_APP_STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
    STATSIG_PROXY_URL_OVERRIDE: '/v1/statsig-proxy',
    REACT_APP_AMPLITUDE_PROXY_URL_OVERRIDE: '/v1/amplitude-proxy',
    AMPLITUDE_PROXY_URL_OVERRIDE: '/v1/amplitude-proxy',
    REACT_APP_TRADING_API_CLIENT_TIMEOUT_MS: '20000',
    REACT_APP_GATING_USE_LOCAL: '1',
    GATING_USE_LOCAL: '1',
    REACT_APP_CONNECT_REST_EXPLORE_SOURCE: 'backend',
    REACT_APP_CHART_PRICE_FIXTURE: '0',
    // Wallet JSON-RPC → Anvil directly (not via frontend proxy; matches dev Anvil harness).
    REACT_APP_LOCAL_ANVIL_FORK: 'true',
    REACT_APP_LOCAL_ANVIL_RPC_1: anvilMainnetRpc,
    // Mainnet-only production E2E build: no Base Anvil on :8546.
    REACT_APP_LOCAL_ANVIL_RPC_8453: '',
    REACT_APP_RPC_USE_BACKEND_PROXY: 'false',
    REACT_APP_RPC_PROXY_APPEND_FALLBACKS: 'false',
    GAS_ESTIMATE_RPC_URL: anvilMainnetRpc,
    REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
    ANVIL_ENABLE_EIP7702_DELEGATION: 'false',
    NODE_OPTIONS: mergeNodeOptions('--no-deprecation --max-old-space-size=8192'),
  })
}
