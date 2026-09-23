/**
 * Resolve LP create/increase token raw amounts from Trading API request shapes.
 * Prefer explicit `amount0`/`amount1`; else map `independentAmount` + `independentToken`
 * and optional dependent (`defaultDependentAmount` / `initialDependentAmount`).
 */

export type LpDepositAmountFields = {
  amount0?: string | { amount?: string } | null
  amount1?: string | { amount?: string } | null
  independentAmount?: string | null
  independentToken?: string | null
  defaultDependentAmount?: string | null
  initialDependentAmount?: string | null
}

export function parseLpRawAmount(v: string | { amount?: string } | null | undefined): string {
  if (v == null) {
    return '0'
  }
  const s = typeof v === 'string' ? v : v.amount
  if (!s || s === '0') {
    return '0'
  }
  try {
    return String(BigInt(s))
  } catch {
    return '0'
  }
}

function isZeroAmount(raw: string): boolean {
  try {
    return BigInt(raw) === 0n
  } catch {
    return true
  }
}

/**
 * @returns `{ amount0, amount1 }` as decimal-string bigints (never empty strings).
 */
export function resolveLpDepositAmounts(request: LpDepositAmountFields): {
  amount0: string
  amount1: string
} {
  let amount0 = parseLpRawAmount(request.amount0 ?? undefined)
  let amount1 = parseLpRawAmount(request.amount1 ?? undefined)

  if (!isZeroAmount(amount0) || !isZeroAmount(amount1)) {
    return { amount0, amount1 }
  }

  const independent = parseLpRawAmount(request.independentAmount ?? undefined)
  if (isZeroAmount(independent)) {
    return { amount0: '0', amount1: '0' }
  }

  const dependent = parseLpRawAmount(
    request.defaultDependentAmount ?? request.initialDependentAmount ?? undefined,
  )
  const token = String(request.independentToken ?? '').toUpperCase()

  if (token === 'TOKEN_1' || token === '1') {
    amount1 = independent
    amount0 = dependent
  } else {
    // TOKEN_0 / missing → treat as token0 (OpenAPI IndependentToken.TOKEN_0)
    amount0 = independent
    amount1 = dependent
  }

  return { amount0, amount1 }
}
