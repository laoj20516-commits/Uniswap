// 常量定义
export const WATERMARK_URL = 'https://app.uniswap.org/images/324x74_App_Watermark.png'

/**
 * Statsig Client SDK Key（本地实现）
 * 与 packages/uniswap/src/features/gating/constants.ts 的 LOCAL_STATSIG_CLIENT_SDK_KEY 保持一致
 * 前端使用本地代理且未配置 STATSIG_API_KEY 时自动使用此 key
 */
export const LOCAL_STATSIG_CLIENT_SDK_KEY = 'local-statsig-dev-client-key'
