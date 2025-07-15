export type Permit2Status = 'idle' | 'running' | 'done' | 'error'

const EXP = 24 * 60 * 60 * 1000 // 1 天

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
        return 'idle'
      }
      if (v.s === 'idle' || v.s === 'running' || v.s === 'done' || v.s === 'error') {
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
