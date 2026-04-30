/** 从请求体读取可覆盖配置（与 tradingApi swappable_tokens 一致）：仅加入合法字段，未传则用 config 默认值 */

export function parseBool(v: unknown): boolean | undefined {
  if (v === undefined || v === null) {return undefined}
  const s = String(v).trim().toLowerCase()
  if (['1', 'true', 'yes'].includes(s)) {return true}
  if (['0', 'false', 'no'].includes(s)) {return false}
  return undefined
}

export function parseIntPositive(v: unknown): number | undefined {
  if (v === undefined || v === null) {return undefined}
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isInteger(n) && n > 0 ? n : undefined
}

export function parseIntNonNegative(v: unknown): number | undefined {
  if (v === undefined || v === null) {return undefined}
  const n = typeof v === 'number' ? v : parseInt(String(v), 10)
  return Number.isInteger(n) && n >= 0 ? n : undefined
}

export function parseFloatPositive(v: unknown): number | undefined {
  if (v === undefined || v === null) {return undefined}
  const n = typeof v === 'number' ? v : parseFloat(String(v))
  return Number.isFinite(n) && n > 0 ? n : undefined
}
