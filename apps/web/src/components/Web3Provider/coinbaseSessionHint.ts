const COINBASE_SESSION_HINT_KEY = 'uniswap:coinbase-session-hint'

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined'
}

export function hasCoinbaseSessionHint(): boolean {
  if (!canUseStorage()) {
    return false
  }
  try {
    return window.localStorage.getItem(COINBASE_SESSION_HINT_KEY) === '1'
  } catch {
    return false
  }
}

export function markCoinbaseSessionHint(): void {
  if (!canUseStorage()) {
    return
  }
  try {
    window.localStorage.setItem(COINBASE_SESSION_HINT_KEY, '1')
  } catch {
    // Ignore storage failures (private mode / quota); connector stays functional.
  }
}

export function clearCoinbaseSessionHint(): void {
  if (!canUseStorage()) {
    return
  }
  try {
    window.localStorage.removeItem(COINBASE_SESSION_HINT_KEY)
  } catch {
    // Ignore storage failures.
  }
}
