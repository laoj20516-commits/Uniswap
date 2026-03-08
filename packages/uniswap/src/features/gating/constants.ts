export enum StatsigCustomAppValue {
  Mobile = 'mobile',
  Extension = 'extension',
}

/**
 * Client SDK Key 用于本地 Statsig 后端（server/src/routes/statsig.ts）
 * 当使用本地代理且未配置 STATSIG_API_KEY 时，前端自动使用此 key
 * 本地后端接受任意 key，此常量仅用于标识「本地开发模式」
 */
export const LOCAL_STATSIG_CLIENT_SDK_KEY = 'local-statsig-dev-client-key'
