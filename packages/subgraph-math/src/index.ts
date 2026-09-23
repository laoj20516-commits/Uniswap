/**
 * 纯 TypeScript 定价 / 比例工具，供 backend、脚本与子图外逻辑复用。
 *
 * **边界：** 不依赖 `@graphprotocol/graph-ts`、`@ethersproject/bignumber`、`@laotl5342/v3-sdk`。
 *
 * **已对齐子图公式的实现**
 * - V3 / V4 池：`sqrtPriceX96ToTokenPrices`；薄封装 `v4PoolHumanPricesFromSqrtPriceX96`（字段名对齐 GraphQL `Pool.token0Price` / `token1Price`）
 * - V4 `Tick`：`v4TickEntityPricesFromTickIdx`（`Tick.price0` / `price1`）；`v4PoolHumanPricesFromTickIdx`（tick + decimals → 与池子 `token0Price`/`token1Price` 同语义）
 * - `deriveSqrtPriceX96FromToken0/1Price`（链下 JSON）
 * - V2：`v2PairPricesFromRawReserves`、`v2PairPricesFromHumanDecimalReserves`；日 K：`resolveV2PairDayHumanPricesFromSubgraphRow`（价列阈值 → 人类储备比）
 * - V3/V4 子图小时/日 K：`resolvePoolHourDayHumanPricesFromSubgraphRow`（价列阈值 → sqrt → tick）
 *
 * **刻意不迁入本包（保持各包职责）**
 * - **子图映射**：`findEthPerToken`、`getTrackedVolumeUSD`、白名单池遍历、Bundle/Pool.load —— 依赖实体存储与 graph-ts。
 * - **uniswap-v4-subgraph `liquidityMath/*`**：`tickMath` / `sqrtPriceMath` / `fullMath` —— 与 `@laotl5342/v3-sdk`（及链上库）重复；链下应直接用 v3-sdk 或官方 `sdk-core`。
 * - **volume-subgraphs**：rebase APR、`growthRate`、Curve 专用 fee —— 强依赖 BigDecimal 与业务常量映射；若需链下复用可另建 `curve-volume-math` 小模块，不宜与子图 Uniswap 公式混为一谈。
 * - **routing-api**：Lambda 路由、缓存、报价编排 —— 无独立「纯公式」；数值来自 **smart-order-router** / on-chain。
 * - **smart-order-router**：`AlphaRouter`、quoter、`sqrtPriceX96AfterList` —— 路由与 `ethers` BigNumber；不应反向依赖本包以免环依赖。
 *
 * **tick / SwapMath：** 仍在 backend `quoteService.calculations`（`TickMath` / `SwapMath`）。
 */

export { Q96, Q192 } from './constants.js'
export { isValidSqrtPriceX96 } from './validation.js'
export {
  parseSqrtPriceX96,
  tryParseSqrtPriceX96,
  formatBigRatio,
  sqrtPriceX96ToTokenPrices,
  type SqrtPriceX96TokenPrices,
} from './sqrtPriceX96.js'
export {
  DERIVE_SQRT_PRICE_SCALE,
  coercePoolNumericString,
  deriveSqrtPriceX96FromToken0Price,
  humanToken0PriceToRawRatio,
  deriveSqrtPriceX96FromToken1Price,
  deriveSqrtRatioX96FromPoolFields,
  type PoolSqrtPriceSourceFields,
} from './deriveSqrtPrice.js'
export { v2PairPricesFromRawReserves, v2PairPricesFromHumanDecimalReserves } from './v2Reserves.js'
export {
  UNISWAP_V3_MIN_TICK,
  UNISWAP_V3_MAX_TICK,
  fastExponentiationFloat,
  formatPositiveFloatPlain,
  v4PoolHumanPricesFromSqrtPriceX96,
  v4PoolHumanPricesFromTickIdx,
  v4TickEntityPricesFromTickIdx,
  type V4TickEntityPrices,
} from './v4Display.js'
export {
  DEFAULT_MIN_USABLE_SUBGRAPH_POOL_PRICE,
  resolvePoolHourDayHumanPricesFromSubgraphRow,
  type PoolHourDayPriceSnapshot,
  type ResolvePoolHourDayHumanPricesOptions,
} from './poolHourDayPrices.js'
export {
  resolveV2PairDayHumanPricesFromSubgraphRow,
  type V2PairDayPriceSnapshot,
  type ResolveV2PairDayHumanPricesOptions,
} from './v2PairDayPrices.js'
