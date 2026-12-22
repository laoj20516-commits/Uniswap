export enum StatsigCustomAppValue {
  Mobile = 'mobile',
  Extension = 'extension',
}

/**
 * 本地 Statsig 占位 Client SDK Key（唯一字面量定义处）。
 *
 * - 前端：`config.statsigApiKey` 在走本地代理 / 本地 backend 时选用此值（见 packages/uniswap/src/config.ts）。
 * - 后端：`backend/src/constants.ts` 仅 re-export，请求须打到自有 `/v1/statsig-proxy`，勿发往 api.statsig.com。
 *
 * @see backend/src/routes/statsig.ts
 */
export const LOCAL_STATSIG_CLIENT_SDK_KEY = 'local-statsig-dev-client-key'
