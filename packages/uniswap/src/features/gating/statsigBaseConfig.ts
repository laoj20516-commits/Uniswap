/**
 * Statsig JS SDK options shared by {@link StatsigProviderWrapper}.
 *
 * ## Local backend parity (same semantics as production proxy)
 * The SDK does **not** talk to Statsig’s cloud when `networkConfig.api` points at your server.
 * This repo’s backend implements the Statsig-shaped API under **`/v1/statsig-proxy`** using the same
 * flag/config definitions as the app:
 * - `backend/src/routes/statsig.ts` — `initialize`, `check_gate`, `get_experiment`, `get_dynamic_config`, …
 * - `backend/src/routes/gatingFlags.ts` — gate names aligned with `packages/uniswap/src/features/gating/flags.ts`
 * - `backend/src/routes/gatingConfigs.ts` — dynamic configs aligned with `.../gating/configs.ts`
 *
 * ## What the frontend must set
 * 1. **Proxy URL** — `uniswapUrls.statsigProxyUrl` (from `urls.ts`): Web dev defaults to `'/v1/statsig-proxy'`
 *    (CRA `setupProxy` → backend). Mobile/extension: set `STATSIG_PROXY_URL_OVERRIDE` or `REACT_APP_BACKEND_BASE_URL`
 *    so `config.statsigProxyUrlOverride` resolves to `…/v1/statsig-proxy`.
 * 2. **SDK key** — `config.statsigApiKey`: real key in prod; for local proxy use
 *    `LOCAL_STATSIG_CLIENT_SDK_KEY` via `resolveStatsigApiKeyFromInputs` when backend/proxy is localhost
 *    (see `packages/uniswap/src/config.ts`).
 * 3. **Optional** — `GET /v1/statsig-proxy/sdk-config` returns the same key string for tooling.
 *
 * The **provider** is the official `StatsigProvider` from `@statsig/react-bindings` (see `StatsigProviderWrapper`
 * and optional `LocalStatsigProvider.tsx` alias); there is no separate forked “local provider”, only this config
 * plus your backend routes.
 */
import { config } from 'uniswap/src/config'
import { uniswapUrls } from 'uniswap/src/constants/urls'
import { getStatsigEnvName } from 'uniswap/src/features/gating/getStatsigEnvName'
import { StatsigOptions, getOverrideAdapter } from 'uniswap/src/features/gating/sdk/statsig'
import { isDevEnv } from 'utilities/src/environment/env'

/**
 * Dev-only: Statsig SDK default network timeout is 10s (`@statsig/client-core` NetworkCore). Local
 * `POST /v1/statsig-proxy/initialize` is fast when the Node process is idle, but a busy backend
 * (e.g. long ExploreStats / RPC work) can delay the response past 10s → console spam and init failures.
 */
export const STATSIG_DEV_NETWORK_TIMEOUT_MS = 60_000

/** Wrapper `StatsigInitWithRetry` should wait slightly longer than {@link STATSIG_DEV_NETWORK_TIMEOUT_MS}. */
export const STATSIG_DEV_WRAPPER_INIT_TIMEOUT_MS = STATSIG_DEV_NETWORK_TIMEOUT_MS + 5_000

export const statsigBaseConfig: StatsigOptions = {
  networkConfig: {
    ...(uniswapUrls.statsigProxyUrl ? { api: uniswapUrls.statsigProxyUrl } : {}),
    ...(isDevEnv() && !config.statsigDisabled
      ? { networkTimeoutMs: STATSIG_DEV_NETWORK_TIMEOUT_MS }
      : {}),
    ...(config.statsigDisabled ? { preventAllNetworkTraffic: true, disableLogging: true } : {}),
  },
  environment: {
    tier: getStatsigEnvName(),
  },
  overrideAdapter: getOverrideAdapter(),
}
