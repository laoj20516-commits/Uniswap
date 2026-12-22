/* eslint-disable import/no-unused-modules */
// Type definition files export types that may be used dynamically, in other packages,
// or are intentionally available for future use as part of the public API
import { Address, Hash } from 'viem'

export type { Address, Hash }

/**
 * 常量定义
 */
export const PERMIT2_TYPE_CONSTANTS = {
  MAX_UINT48: 281474976710655n, // 2^48 - 1
  MAX_UINT160: (1n << 160n) - 1n,
  MAX_UINT256: (1n << 256n) - 1n,

  // 时间常量（单位：天）
  DEFAULT_EXPIRATION_DAYS: 30,
  DEFAULT_DEADLINE_DAYS: 7,
  MIN_DEADLINE_SECONDS: 300, // 5分钟

  // 安全校验
  SUPPORTED_CHAINS: [
    1, // Ethereum Mainnet
    10, // Optimism
    56, // BSC
    130, // Unichain
    137, // Polygon
    143, // Monad
    324, // zkSync
    480, // World Chain
    1868, // Soneium
    42161, // Arbitrum
    8453, // Base
    43114, // Avalanche
    42220, // Celo
    81457, // Blast
    7777777, // Zora
    5, // Goerli
    11155111, // Sepolia
    1301, // Unichain Sepolia
  ] as const,
}

/**
 * EIP-2612 许可详细数据
 */
export interface PermitDetails {
  /** ERC20 代币地址 (EIP-55 校验) */
  token: Address

  /** 授权数量 (必须为非负整数) */
  amount: bigint

  /** 授权过期时间 (uint48 时间戳，秒) */
  expiration: bigint

  /** 防重放攻击标识符 (必须单调递增) */
  nonce: bigint
}

/**
 * Uniswap Permit2 基础授权结构
 */
export interface PermitSingle {
  /** 授权详情 */
  details: PermitDetails

  /** 被授权地址 */
  spender: Address

  /** 签名有效期 (uint48 时间戳，秒) */
  sigDeadline: bigint
}

/**
 * 安全增强型授权结构 (包含链 ID)
 */
export interface EnhancedPermitSingle extends PermitSingle {
  /** 链ID (必须为正整数) */
  chainId: number
}

/**
 * 序列化授权结构 (支持 JSON 安全传输)
 */
export interface SerializablePermitSingle {
  details: {
    token: string
    amount: string
    expiration: string
    nonce: string
  }
  spender: string
  sigDeadline: string
  chainId?: number
}

/**
 * Permit2 签名结果
 */
export interface Permit2SignatureResult {
  /** 签名数据 */
  signature: Hash

  /** 授权数据 */
  permit: EnhancedPermitSingle

  /** 签名时间 */
  signedAt: number

  /** 有效期 (秒) */
  validFor: number
}

/**
 * Permit2 签名验证结果
 */
export interface Permit2VerificationResult {
  /** 验证是否通过 */
  valid: boolean

  /** 无效原因 (如果 valid 为 false) */
  reason?: string

  /** 签名者地址 */
  signer?: Address

  /** 签名是否已过期 */
  expired?: boolean

  /** 剩余有效时间 (秒) */
  timeRemaining?: number
}

/**
 * Permit2 授权选项
 */
export interface PermitOptions {
  token: Address
  spender: Address
  amount: bigint
  options?: {
    nonce?: bigint
    deadlineSeconds?: number
    chainId?: number
    expirationSeconds?: number
  }
}

/**
 * 类型守卫函数
 */

export function isPermitDetails(obj: unknown): obj is PermitDetails {
  if (!obj || typeof obj !== 'object') {
    return false
  }

  const details = obj as Partial<PermitDetails>
  return (
    typeof details.token === 'string' &&
    typeof details.amount === 'bigint' &&
    typeof details.expiration === 'bigint' &&
    typeof details.nonce === 'bigint' &&
    details.amount >= 0n &&
    details.expiration >= 0n &&
    details.expiration <= PERMIT2_TYPE_CONSTANTS.MAX_UINT48 &&
    details.nonce >= 0n &&
    details.nonce <= PERMIT2_TYPE_CONSTANTS.MAX_UINT48
  )
}

export function isPermitSingle(obj: unknown): obj is PermitSingle {
  if (!obj || typeof obj !== 'object') {
    return false
  }

  const permit = obj as Partial<PermitSingle>
  return (
    isPermitDetails(permit.details as unknown) &&
    typeof permit.spender === 'string' &&
    typeof permit.sigDeadline === 'bigint' &&
    permit.sigDeadline >= 0n &&
    permit.sigDeadline <= PERMIT2_TYPE_CONSTANTS.MAX_UINT48
  )
}

export function isEnhancedPermitSingle(data: unknown): data is EnhancedPermitSingle {
  if (!isPermitSingle(data)) {
    return false
  }

  const enhanced = data as Partial<EnhancedPermitSingle>
  return (
    typeof enhanced.chainId === 'number' &&
    enhanced.chainId > 0 &&
    PERMIT2_TYPE_CONSTANTS.SUPPORTED_CHAINS.includes(enhanced.chainId as any)
  )
}

export function isSerializablePermitSingle(obj: unknown): obj is SerializablePermitSingle {
  if (!obj || typeof obj !== 'object') {
    return false
  }

  const serialized = obj as Partial<SerializablePermitSingle>
  return (
    typeof serialized.details === 'object' &&
    typeof serialized.details?.token === 'string' &&
    typeof serialized.details?.amount === 'string' &&
    typeof serialized.details?.expiration === 'string' &&
    typeof serialized.details?.nonce === 'string' &&
    typeof serialized.spender === 'string' &&
    typeof serialized.sigDeadline === 'string' &&
    (serialized.chainId === undefined || typeof serialized.chainId === 'number')
  )
}

export function isPermit2SignatureResult(obj: unknown): obj is Permit2SignatureResult {
  if (!obj || typeof obj !== 'object') {
    return false
  }

  const result = obj as Partial<Permit2SignatureResult>
  return (
    typeof result.signature === 'string' &&
    isEnhancedPermitSingle(result.permit) &&
    typeof result.signedAt === 'number' &&
    typeof result.validFor === 'number' &&
    result.validFor >= 0
  )
}

/**
 * 工具类型
 */

export type BigIntToString<T> = {
  [K in keyof T]: T[K] extends bigint ? string : T[K] extends object ? BigIntToString<T[K]> : T[K]
}

export type StringToBigInt<T> = {
  [K in keyof T]: T[K] extends string
    ? T[K] extends `0x${string}`
      ? T[K]
      : bigint
    : T[K] extends object
    ? StringToBigInt<T[K]>
    : T[K]
}

/**
 * EIP-712 类型定义
 */

export interface Permit2Domain {
  name: string
  chainId: number
  verifyingContract: Address
}

export interface Permit2Types {
  PermitSingle: Array<{ name: string; type: string }>
  PermitDetails: Array<{ name: string; type: string }>
}

/**
 * 参数接口
 */

export interface Permit2GenerationParams {
  token: Address
  spender: Address
  amount: bigint
  chainId: number
  options?: PermitOptions
}

export interface PermitMetadata {
  /** 生成时间 */
  generatedAt: Date

  /** 签名者地址 */
  signer?: Address

  /** 网络名称 */
  network: string

  /** 代币符号 */
  tokenSymbol?: string

  /** 代币名称 */
  tokenName?: string
}

export interface PermitSubmissionRequest {
  /** 签名数据 */
  signature: Hash

  /**
   * Wire-format permit (stringified bigint fields). Must match backend
   * `Permit2SerializedPermitSchema` / production `submitPermit2` payload.
   */
  permitData: SerializablePermitSingle

  /** 发送者地址 */
  from: Address

  /** 链ID */
  chainId: number
}

export interface PermitSubmissionResponse {
  /** 交易哈希 */
  txHash: Hash

  /** 交易状态 */
  status: 'pending' | 'success' | 'failed'

  /** 处理时间 */
  processedAt: number
}
