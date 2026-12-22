import { getCurrentTimestamp } from '../../services/time-helpers/index.js'

interface CircuitBreakerState {
  failures: number
  openedAtMs: number | null
}

export interface CircuitBreakerOptions {
  failureThreshold: number
  openWindowMs: number
}

const states = new Map<string, CircuitBreakerState>()

function readState(key: string): CircuitBreakerState {
  const state = states.get(key)
  if (state) {
    return state
  }
  const created: CircuitBreakerState = { failures: 0, openedAtMs: null }
  states.set(key, created)
  return created
}

export function isCircuitOpen(key: string, options: CircuitBreakerOptions): boolean {
  const state = readState(key)
  if (state.openedAtMs == null) {
    return false
  }
  const now = getCurrentTimestamp()
  if (now - state.openedAtMs >= options.openWindowMs) {
    state.openedAtMs = null
    state.failures = 0
    return false
  }
  return true
}

export function recordCircuitFailure(key: string, options: CircuitBreakerOptions): void {
  const state = readState(key)
  state.failures += 1
  if (state.failures >= options.failureThreshold && state.openedAtMs == null) {
    state.openedAtMs = getCurrentTimestamp()
  }
}

export function recordCircuitSuccess(key: string): void {
  const state = readState(key)
  state.failures = 0
  state.openedAtMs = null
}
