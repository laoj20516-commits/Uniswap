/**
 * sqrtPriceX96 字符串是否可用于定价计算（与 backend quote 校验语义一致）。
 */
export function isValidSqrtPriceX96(sqrtPriceX96: string | undefined): boolean {
  if (sqrtPriceX96 === undefined) return false
  const t = sqrtPriceX96.trim()
  if (t === '' || t === '0' || t === '0x0') return false
  try {
    const n = BigInt(t)
    return n > 0n
  } catch {
    return false
  }
}
