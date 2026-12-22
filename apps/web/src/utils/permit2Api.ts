import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { Address } from 'viem'

const VITE_API_BASE = readReactAppEnvVar('REACT_APP_API_BASE') || ''

export async function checkPermitStatusAPI(addr: string, chainId: number, token: Address) {
  // Normalize base to avoid duplicated `/api/api/...` when REACT_APP_API_BASE already ends with `/api`.
  const rawBase = VITE_API_BASE.trim().replace(/\/$/, '')
  const base = rawBase.endsWith('/api') ? rawBase.slice(0, -4) : rawBase
  const params = new URLSearchParams({
    address: addr,
    chainId: String(chainId),
    token,
  })
  const url = `${base}/api/permit2/status?${params.toString()}`
  const res = await fetch(url)
  if (!res.ok) {
    return { hasPermit: false, nonce: '0' }
  }
  return res.json() as Promise<{ hasPermit: boolean; nonce: string }>
}
