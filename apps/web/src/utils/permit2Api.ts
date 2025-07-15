import { Address } from 'viem'

const VITE_API_BASE = process.env.REACT_APP_API_BASE || ''

export async function checkPermitStatusAPI(addr: string, chainId: number, token: Address) {
  // 强制加 /api 前缀，确保无论 .env 如何配置都能命中后端
  const base = VITE_API_BASE.replace(/\/permit2.*/, '').replace(/\/$/, '')
  const url = `${base}/api/permit2/status?address=${addr}&chainId=${chainId}&token=${token}`
  const res = await fetch(url)
  if (!res.ok) {
    return { hasPermit: false, nonce: '0' }
  }
  return res.json() as Promise<{ hasPermit: boolean; nonce: string }>
}
