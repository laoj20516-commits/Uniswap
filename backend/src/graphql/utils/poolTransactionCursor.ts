/**
 * Pool Transaction Cursor - keyset pagination by sort field (WEB-3236)
 *
 * Cursor format: base64url(JSON({ o, sv, t, i }))
 * - o: orderBy (USD_VALUE | TOKEN0_QUANTITY | TOKEN1_QUANTITY | TIMESTAMP)
 * - sv: sortValue (numeric value of the sort field)
 * - t: timestamp
 * - i: id (transaction hash for tiebreaker)
 */

export interface PoolTransactionCursorPayload {
  o: string
  sv: number
  t: number
  i: string
}

export function encodePoolTransactionCursor(
  orderBy: string,
  sortValue: number,
  timestamp: number,
  id: string
): string {
  const payload: PoolTransactionCursorPayload = { o: orderBy, sv: sortValue, t: timestamp, i: id }
  const json = JSON.stringify(payload)
  return Buffer.from(json, 'utf-8').toString('base64url')
}

export function decodePoolTransactionCursor(after: string): PoolTransactionCursorPayload | null {
  try {
    const json = Buffer.from(after, 'base64url').toString('utf-8')
    const payload = JSON.parse(json) as PoolTransactionCursorPayload
    if (typeof payload.o === 'string' && typeof payload.sv === 'number' && typeof payload.t === 'number' && typeof payload.i === 'string') {
      return payload
    }
    return null
  } catch {
    return null
  }
}

function getSortValue(
  tx: { usdValue?: { value?: unknown }; token0Quantity?: string | number; token1Quantity?: string | number; timestamp?: number },
  orderBy: string
): number {
  switch (orderBy) {
    case 'USD_VALUE':
      return parseFloat(String(tx.usdValue?.value ?? 0)) || 0
    case 'TOKEN0_QUANTITY':
      return Math.abs(parseFloat(String(tx.token0Quantity ?? 0)) || 0)
    case 'TOKEN1_QUANTITY':
      return Math.abs(parseFloat(String(tx.token1Quantity ?? 0)) || 0)
    case 'TIMESTAMP':
    default:
      return Number(tx.timestamp ?? 0)
  }
}

/** Return timestamp to use for subgraph timestampCursor when after cursor is provided */
export function getTimestampCursorFromAfter(after: string): number | undefined {
  const payload = decodePoolTransactionCursor(after)
  return payload?.t
}

function getTxId(tx: { id?: string; hash?: string }): string {
  return tx.id ?? tx.hash ?? ''
}

/**
 * Filter transactions to those "after" the cursor in sort order, then sort and take first N.
 * For desc (asc=false): "after" = lower sortValue or same with older timestamp
 * For asc: "after" = higher sortValue or same with newer timestamp
 */
export function filterSortAndTake<T extends { usdValue?: { value?: unknown }; token0Quantity?: string | number; token1Quantity?: string | number; timestamp?: number; id?: string; hash?: string }>(
  txs: T[],
  orderBy: string,
  asc: boolean,
  after: string | null | undefined,
  first: number
): T[] {
  const payload = after ? decodePoolTransactionCursor(after) : null
  let filtered = txs

  if (payload) {
    filtered = txs.filter((tx) => {
      const sv = getSortValue(tx, orderBy)
      const t = Number(tx.timestamp ?? 0)
      const id = getTxId(tx)
      if (asc) {
        if (sv > payload.sv) {return true}
        if (sv < payload.sv) {return false}
        if (t > payload.t) {return true}
        if (t < payload.t) {return false}
        return id > payload.i
      } else {
        if (sv < payload.sv) {return true}
        if (sv > payload.sv) {return false}
        if (t < payload.t) {return true}
        if (t > payload.t) {return false}
        return id < payload.i
      }
    })
  }

  const mult = asc ? 1 : -1
  const sorted = [...filtered].sort((a, b) => {
    const svA = getSortValue(a, orderBy)
    const svB = getSortValue(b, orderBy)
    const diff = svA - svB
    if (diff !== 0) {return mult * (diff > 0 ? 1 : -1)}
    const tA = Number(a.timestamp ?? 0)
    const tB = Number(b.timestamp ?? 0)
    const tDiff = tA - tB
    if (tDiff !== 0) {return mult * (tDiff > 0 ? 1 : -1)}
    const idA = getTxId(a)
    const idB = getTxId(b)
    return idA.localeCompare(idB)
  })

  return sorted.slice(0, first)
}
