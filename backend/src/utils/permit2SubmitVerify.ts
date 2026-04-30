import type { Hash } from 'viem'
import { getLogger } from './logger.js'
import { buildMessage } from './permit712.js'
import { isValidPermit2Signature } from './verifyPermit.js'
import { getPermit2Address } from './permit2address.js'

const log = getLogger()

/** 与前端 `SerializablePermitSingle` 对齐（JSON 传输 bigint 为 string） */
export type PermitDataSerialized = {
  details: {
    token: string
    amount: string | number
    expiration: string | number
    nonce: string | number
  }
  spender: string
  sigDeadline: string | number
  chainId?: string | number
}

export function isFullPermitData(permitData: unknown): permitData is PermitDataSerialized {
  if (!permitData || typeof permitData !== 'object') {
    return false
  }
  const p = permitData as Record<string, unknown>
  const d = p.details
  if (!d || typeof d !== 'object') {
    return false
  }
  const det = d as Record<string, unknown>
  return (
    typeof det.token === 'string' &&
    (typeof det.amount === 'string' || typeof det.amount === 'number') &&
    (typeof det.expiration === 'string' || typeof det.expiration === 'number') &&
    (typeof det.nonce === 'string' || typeof det.nonce === 'number') &&
    typeof p.spender === 'string' &&
    (typeof p.sigDeadline === 'string' || typeof p.sigDeadline === 'number')
  )
}

export function parsePositiveChainId(chainId: unknown): number | null {
  const n = typeof chainId === 'string' ? Number(chainId.trim()) : Number(chainId)
  if (!Number.isFinite(n) || n <= 0 || !Number.isInteger(n)) {
    return null
  }
  return n
}

/**
 * 校验 PermitSingle EIP-712 签名是否由 `from` 地址签署（链 ID 须受支持）。
 */
export async function verifyPermit2Submittal(params: {
  chainId: number
  from: string
  signature: string
  permitData: PermitDataSerialized
}): Promise<boolean> {
  const { chainId, from, signature, permitData } = params
  try {
    getPermit2Address(chainId)
  } catch {
    return false
  }
  const innerChain = permitData.chainId
  if (innerChain !== undefined && innerChain !== null) {
    const c = parsePositiveChainId(innerChain)
    if (c !== chainId) {
      return false
    }
  }
  const msg = buildMessage(
    permitData.details.token as `0x${string}`,
    BigInt(String(permitData.details.amount)),
    BigInt(String(permitData.details.expiration)),
    BigInt(String(permitData.details.nonce)),
    permitData.spender as `0x${string}`,
    BigInt(String(permitData.sigDeadline))
  )
  try {
    return await isValidPermit2Signature(chainId, msg, signature as Hash, from as `0x${string}`)
  } catch (err) {
    log.warn('verifyPermit2Submittal: typed data verify threw', { err })
    return false
  }
}
