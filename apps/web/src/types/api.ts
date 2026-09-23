import type { SerializablePermitSingle } from 'types/permit2'

export interface ApiResponse<T = any> {
  success: boolean
  data?: T
  error?: string
  code?: string
}

export interface TransactionResult {
  hash: string
  from: string
  to: string
  value: string
  data: string
  chainId: number
}

/** Wire body for POST /api/permit2/submit — same shape as `submitPermit2` / backend schema. */
export interface Permit2RequestBody {
  signature: string
  permitData: SerializablePermitSingle
  from: string
  chainId: number
}

export interface ValidationResult {
  valid: boolean
  error?: string
  data?: Permit2RequestBody
}
