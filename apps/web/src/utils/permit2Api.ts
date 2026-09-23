import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { Address } from 'viem'

const VITE_API_BASE = readReactAppEnvVar('REACT_APP_API_BASE') || ''

export type Permit2StatusResponse = {
  /** Stored Layer B (Permit2→UR) signature exists. Not ERC-20→Permit2. */
  hasStoredPermitSig: boolean
  nonce: string
}

type Permit2StatusWireBody = {
  hasStoredPermitSig?: boolean
  /** Wire alias retained by backend for older clients. */
  hasPermit?: boolean
  nonce?: string
}

function normalizePermit2Status(body: Permit2StatusWireBody): Permit2StatusResponse {
  return {
    hasStoredPermitSig: body.hasStoredPermitSig === true || body.hasPermit === true,
    nonce: typeof body.nonce === 'string' ? body.nonce : '0',
  }
}

export async function checkPermitStatusAPI(
  addr: string,
  chainId: number,
  token: Address,
): Promise<Permit2StatusResponse> {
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
    return { hasStoredPermitSig: false, nonce: '0' }
  }
  const body = (await res.json()) as Permit2StatusWireBody
  return normalizePermit2Status(body)
}

/** Optional connect→swap reuse probe (quote already carries `permitSignature` when available). */
export async function fetchReusablePermit2API(args: {
  address: string
  chainId: number
  token: Address
  spender: Address
  nonce: string
}): Promise<{ reusable: false } | { reusable: true; signature: string; permitData: unknown }> {
  const rawBase = VITE_API_BASE.trim().replace(/\/$/, '')
  const base = rawBase.endsWith('/api') ? rawBase.slice(0, -4) : rawBase
  const params = new URLSearchParams({
    address: args.address,
    chainId: String(args.chainId),
    token: args.token,
    spender: args.spender,
    nonce: args.nonce,
  })
  const res = await fetch(`${base}/api/permit2/reusable?${params.toString()}`)
  if (!res.ok) {
    return { reusable: false }
  }
  return res.json()
}
