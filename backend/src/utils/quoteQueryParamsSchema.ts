/**
 * Quote 请求参数校验：与 Uniswap routing-api 的 QuoteQueryParamsJoi / injector-sor 对齐。
 * 参考：
 * - https://github.com/Uniswap/routing-api/blob/main/lib/handlers/quote/schema/quote-schema.ts
 * - https://github.com/Uniswap/routing-api/blob/main/lib/handlers/injector-sor.ts（SUPPORTED_CHAINS）
 *
 * 字段名使用本后端 Trading API 的 QuoteRequest（tokenIn/tokenOut/amount/type 等），
 * 校验规则与 routing-api 一致：amount 非负整数串且长度上限、slippage 范围、仅允许 routing-api 同款链。
 */

import { z } from 'zod'
import { QUOTE_SLIPPAGE_TOLERANCE_MAX } from '@uniswap/trading-api-route-types'

export { QUOTE_SLIPPAGE_TOLERANCE_MAX }

/**
 * Quote 允许的 chainId 集合：与 Uniswap routing-api injector-sor.ts 的 SUPPORTED_CHAINS 一致。
 * tokenInChainId / tokenOutChainId 必须在此列表中，否则返回 400。
 */
export const QUOTE_SUPPORTED_CHAIN_IDS: readonly number[] = [
  1,        // MAINNET
  10,       // OPTIMISM
  42161,    // ARBITRUM_ONE
  137,      // POLYGON
  11155111, // SEPOLIA
  42220,    // CELO
  44787,    // CELO_ALFAJORES
  56,       // BNB
  43114,    // AVALANCHE
  8453,     // BASE
  81457,    // BLAST
  7777777,  // ZORA
  324,      // ZKSYNC
  59144,    // LINEA
  480,      // WORLDCHAIN
  196,      // XLAYER (OKX X Layer mainnet)
  143,      // MONAD
  1301,     // UNICHAIN_SEPOLIA (GraphQL ASTROCHAIN_SEPOLIA)
  84532,    // BASE_SEPOLIA
  130,      // UNICHAIN
  1868,     // SONEIUM
] as const

export const QUOTE_SUPPORTED_CHAIN_IDS_SET = new Set<number>(QUOTE_SUPPORTED_CHAIN_IDS)

const QUOTE_CHAIN_IDS_STR = QUOTE_SUPPORTED_CHAIN_IDS.join(', ')

/** tokenInChainId / tokenOutChainId：必须为 routing-api SUPPORTED_CHAINS 之一 */
export const QuoteChainIdSchema = z
  .number()
  .int()
  .positive()
  .refine(
    (id) => QUOTE_SUPPORTED_CHAIN_IDS_SET.has(id),
    { message: `Chain ID must be one of Uniswap routing-api SUPPORTED_CHAINS: ${QUOTE_CHAIN_IDS_STR}` }
  )

/** amount 最大长度（routing-api: .max(77)，对应 < 2^256） */
export const QUOTE_AMOUNT_MAX_LENGTH = 77

/** quote 请求中 deadline 上限（秒），与 routing-api 一致（180 分钟） */
export const QUOTE_DEADLINE_MAX_SECONDS = 10800

/** amount：非负整数串，长度不超过 QUOTE_AMOUNT_MAX_LENGTH */
export const QuoteAmountSchema = z
  .string()
  .regex(/^[0-9]+$/, 'Amount must be a non-negative integer string')
  .max(QUOTE_AMOUNT_MAX_LENGTH, `Amount must not exceed ${QUOTE_AMOUNT_MAX_LENGTH} digits`)

/** slippageTolerance：0–20，最多 2 位小数（与 routing-api .min(0).max(20).precision(2) 一致） */
export const QuoteSlippageToleranceSchema = z
  .number()
  .min(0, 'slippageTolerance must be >= 0')
  .max(QUOTE_SLIPPAGE_TOLERANCE_MAX, `slippageTolerance must not exceed ${QUOTE_SLIPPAGE_TOLERANCE_MAX}%`)

/** type：exactIn / exactOut 对应本 API 的 EXACT_INPUT / EXACT_OUTPUT */
export const QuoteTradeTypeSchema = z.enum(['EXACT_INPUT', 'EXACT_OUTPUT'])

/** 可选的 quote 级 deadline（秒），不超过 QUOTE_DEADLINE_MAX_SECONDS（用于将来扩展） */
export const QuoteDeadlineSchema = z
  .number()
  .int()
  .positive()
  .max(QUOTE_DEADLINE_MAX_SECONDS, `deadline must not exceed ${QUOTE_DEADLINE_MAX_SECONDS} seconds (180 minutes)`)
