/**
 * 交易相关界限常量：与前端约定一致（WEB-1984 起 deadline 统一为分钟）
 * - 滑点：与 packages/uniswap/src/constants/transactions.ts 一致
 * - 截止时间：与 apps/web/src/constants/misc.ts、packages/uniswap/src/constants/transactions.ts 一致；
 *   前端应用内与 Redux 存「分钟」，仅在链/API 边界换算为 unix 秒。本文件以分钟定义业务常量，
 *   API 入参为 unix 秒，校验时用 MAX_CUSTOM_DEADLINE_SECONDS。
 *
 * 修改本文件时须同步修改前端对应 constants。
 */

// Slippage tolerances are percentages (e.g. 5 = 5%)
/** 自动滑点下限 (%) */
export { MIN_AUTO_SLIPPAGE_TOLERANCE } from '@uniswap/trading-api-route-types'
/** 自动滑点上限 (%) — canonical value in `@uniswap/trading-api-route-types`. */
export { MAX_AUTO_SLIPPAGE_TOLERANCE } from '@uniswap/trading-api-route-types'
/** 用户自定义滑点上限 (%) */
export { MAX_CUSTOM_SLIPPAGE_TOLERANCE } from '@uniswap/trading-api-route-types'
/** 危险滑点阈值 (%)，超过则前端显示警告 */
export { SLIPPAGE_CRITICAL_TOLERANCE } from '@uniswap/trading-api-route-types'

// Deadline：与前端一致，业务常量为分钟；API 接收 unix 秒，校验用秒
/** 默认自定义截止时间（分钟），与前端 DEFAULT_CUSTOM_DEADLINE / misc 默认一致 */
export const DEFAULT_CUSTOM_DEADLINE_MINUTES = 30
/** LP/迁移等接口未传 deadline 时的默认值（分钟），与前端常用 20 分钟一致 */
export const DEFAULT_LP_DEADLINE_MINUTES = 20
/** 截止时间警告阈值（分钟） */
export const WARNING_DEADLINE_TOLERANCE_MINUTES = 60
/** 自定义截止时间上限（分钟），3 天 */
export const MAX_CUSTOM_DEADLINE_MINUTES = 3 * 24 * 60
/** 自定义截止时间上限（秒），仅用于校验 API 请求中的 deadline（前端在边界已转为 unix 秒） */
export const MAX_CUSTOM_DEADLINE_SECONDS = MAX_CUSTOM_DEADLINE_MINUTES * 60

/** Bridge 报价独占期（分钟），quoteTimestamp + 此值*60 为 exclusivityDeadline */
export const BRIDGE_EXCLUSIVITY_DEADLINE_MINUTES = 5
/** Bridge 报价填充截止（分钟），quoteTimestamp + 此值*60 为 fillDeadline */
export const BRIDGE_FILL_DEADLINE_MINUTES = 60

/**
 * Across Protocol Ethereum SpokePool (mainnet).
 * 与前端 packages/uniswap/src/features/transactions/swap/utils/routing.ts ACROSS_DAPP_INFO.address 保持一致。
 * See https://docs.across.to/reference/contract-addresses
 */
export { ACROSS_ETHEREUM_SPOKE_POOL } from '@laotl5342/across-contracts/contractEncoding'
