// 常量定义
export const WATERMARK_URL = 'https://app.uniswap.org/images/324x74_App_Watermark.png'

/**
 * 与 `packages/uniswap/src/features/gating/constants.ts` 中 `LOCAL_STATSIG_CLIENT_SDK_KEY` 必须一致。
 * 不在此做跨包 re-export：Node ESM 运行时对 `../../packages/uniswap/.../constants.js` 的解析会报「无此命名导出」。
 */
export const LOCAL_STATSIG_CLIENT_SDK_KEY = 'local-statsig-dev-client-key'
