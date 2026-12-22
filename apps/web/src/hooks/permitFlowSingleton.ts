import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { isDevEnv } from 'utilities/src/environment/env'

export type Permit2Status = 'idle' | 'running' | 'done' | 'error'

const EXP = 24 * 60 * 60 * 1000 // 1 天
const RUNNING_STALE_MS = (() => {
  const fromEnv = Number(readReactAppEnvVar('REACT_APP_PERMIT2_RUNNING_STALE_MS') || '')
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  // 本地联调优先快速恢复；生产保持较长窗口避免误判。
  return isDevEnv() ? 30 * 1000 : 2 * 60 * 1000
})()

function getStorageKey(address?: string, chainId?: number) {
  return `permit2Status:${address ?? 'unknown'}:${chainId ?? 'unknown'}`
}

const statusCache: Record<string, Permit2Status> = {}

export const getPermit2Status = (address?: string, chainId?: number): Permit2Status => {
  const key = getStorageKey(address, chainId)
  const raw = localStorage.getItem(key)
  if (raw) {
    try {
      const v = JSON.parse(raw)
      if (v.t && Date.now() - v.t > EXP) {
        localStorage.removeItem(key)
        statusCache[key] = 'idle'
        return 'idle'
      }
      if (v.s === 'idle' || v.s === 'running' || v.s === 'done' || v.s === 'error') {
        if (v.s === 'running' && v.t && Date.now() - v.t > RUNNING_STALE_MS) {
          localStorage.setItem(key, JSON.stringify({ s: 'idle', t: Date.now() }))
          statusCache[key] = 'idle'
          return 'idle'
        }
        statusCache[key] = v.s
        return v.s
      }
    } catch {
      // Ignore parsing errors
    }
  }
  return statusCache[key] ?? 'idle'
}

export const setPermit2Status = (s: Permit2Status, address?: string, chainId?: number) => {
  const key = getStorageKey(address, chainId)
  statusCache[key] = s
  localStorage.setItem(key, JSON.stringify({ s, t: Date.now() }))
}
