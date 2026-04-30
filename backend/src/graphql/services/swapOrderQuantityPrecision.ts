type JsonLike = null | boolean | number | string | JsonLike[] | { [k: string]: JsonLike }

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isRoundedZeroString(v: unknown): v is string {
  return typeof v === 'string' && /^0(?:\.0+)$/.test(v)
}

function toMinimumPositiveDecimalString(decimals: number): string {
  if (!Number.isFinite(decimals) || decimals <= 0) {
    return '1'
  }
  const d = Math.floor(decimals)
  return `0.${'0'.repeat(Math.max(0, d - 1))}1`
}

function normalizeQuantityField(
  obj: Record<string, unknown>,
  quantityKey: 'inputTokenQuantity' | 'outputTokenQuantity',
  tokenKey: 'inputToken' | 'outputToken',
): void {
  const raw = obj[quantityKey]
  if (!isRoundedZeroString(raw)) {
    return
  }
  const token = obj[tokenKey]
  if (!isObject(token)) {
    return
  }
  const decimals = token.decimals
  if (typeof decimals !== 'number' || !Number.isFinite(decimals) || decimals <= 6) {
    return
  }
  obj[quantityKey] = toMinimumPositiveDecimalString(decimals)
}

function maybeNormalizeSwapOrderDetailsObject(obj: Record<string, unknown>): void {
  // Keep scope tight: only normalize on swap-order detail payloads.
  const looksLikeSwapOrderDetails =
    obj.__typename === 'SwapOrderDetails' ||
    (typeof obj.swapOrderType === 'string' &&
      ('inputTokenQuantity' in obj || 'outputTokenQuantity' in obj) &&
      ('inputToken' in obj || 'outputToken' in obj))

  if (!looksLikeSwapOrderDetails) {
    return
  }

  normalizeQuantityField(obj, 'inputTokenQuantity', 'inputToken')
  normalizeQuantityField(obj, 'outputTokenQuantity', 'outputToken')
}

function walkAndNormalize(node: JsonLike): void {
  if (Array.isArray(node)) {
    for (const item of node) {
      walkAndNormalize(item)
    }
    return
  }
  if (!isObject(node)) {
    return
  }
  maybeNormalizeSwapOrderDetailsObject(node)
  for (const value of Object.values(node)) {
    walkAndNormalize(value as JsonLike)
  }
}

export function normalizeSwapOrderQuantitiesInInterfaceResponse<T>(body: T): T {
  if (!isObject(body) && !Array.isArray(body)) {
    return body
  }
  walkAndNormalize(body as JsonLike)
  return body
}

