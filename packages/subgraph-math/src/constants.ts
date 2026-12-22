/** Uniswap V3 fixed-point：sqrtPrice 以 Q64.96 存储 */
export const Q96 = 2n ** 96n

/** (2^96)^2 = 2^192，用于 sqrtPriceX96² / Q192 得到原始 amount1/amount0 比 */
export const Q192 = 2n ** 192n
