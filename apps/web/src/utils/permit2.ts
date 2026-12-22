import { PERMIT2_ABI } from 'constants/abis'
import { getPermit2Address, PERMIT2_CONSTANTS } from 'constants/permit2'
import type {
  EnhancedPermitSingle,
  PermitDetails,
  PermitSingle,
  Permit2SignatureResult,
  Permit2VerificationResult,
  PermitSubmissionRequest,
  PermitSubmissionResponse,
  SerializablePermitSingle,
} from 'types/permit2'
import { CSRF_HEADER_NAME } from 'utilities/src/csrf/names'
import { getLogger } from 'utilities/src/logger/logger'
import { Address, Hash, isAddress, PublicClient, WalletClient } from 'viem'

// Re-export types from types/permit2.ts for backward compatibility
export type {
  SerializablePermitSingle,
  Permit2SignatureResult,
  Permit2VerificationResult,
  PermitSubmissionRequest,
  PermitSubmissionResponse,
}

// 当前时间戳（秒）
export const getCurrentTimestamp = (): bigint => BigInt(Math.floor(Date.now() / 1000))

// ========================
// 类型验证函数
// ========================

/**
 * 验证地址格式是否正确
 */
export function validateAddress(address: unknown, fieldName: string): Address {
  if (!address || typeof address !== 'string') {
    throw new Error(`${fieldName} 必须是字符串`)
  }

  if (!isAddress(address)) {
    throw new Error(`${fieldName} 必须是有效的以太坊地址`)
  }

  return address
}

/**
 * 验证数值是否在 uint48 范围内
 */
export function validateUint48(value: bigint, fieldName: string): void {
  if (value < 0n || value > PERMIT2_CONSTANTS.MAX_UINT48) {
    throw new Error(`${fieldName} 必须在 uint48 范围内 (0 到 ${PERMIT2_CONSTANTS.MAX_UINT48})`)
  }
}

/**
 * 验证数值是否在 uint160 范围内
 */
export function validateUint160(value: bigint, fieldName: string): void {
  if (value < 0n || value > PERMIT2_CONSTANTS.MAX_UINT160) {
    throw new Error(`${fieldName} 必须在 uint160 范围内 (0 到 ${PERMIT2_CONSTANTS.MAX_UINT160})`)
  }
}

/**
 * 验证时间戳是否有效
 */
export function validateTimestamp(timestamp: bigint, fieldName: string): void {
  const now = getCurrentTimestamp()

  if (timestamp < now) {
    throw new Error(`${fieldName} 不能小于当前时间`)
  }

  if (timestamp < now + BigInt(PERMIT2_CONSTANTS.MIN_EXPIRATION)) {
    throw new Error(`${fieldName} 必须至少比当前时间大 ${PERMIT2_CONSTANTS.MIN_EXPIRATION} 秒`)
  }
}

/**
 * 验证哈希格式是否正确
 * @param hash 要验证的哈希字符串
 * @param fieldName 字段名称，用于错误提示
 * @returns 验证后的哈希值
 */
export function validateHash(hash: unknown, fieldName: string): Hash {
  if (!hash || typeof hash !== 'string') {
    throw new Error(`${fieldName} 必须是字符串`)
  }

  if (!/^0x[a-f\d]{1,64}$/i.test(hash)) {
    throw new Error(`${fieldName} 必须是有效的以太坊哈希值`)
  }

  return hash as Hash
}

/**
 * 标准化地址格式
 */
export function normalizeAddress(addr: unknown): Address {
  if (!addr || typeof addr !== 'string') {
    throw new Error('地址必须是字符串')
  }

  try {
    return validateAddress(addr.toLowerCase(), '地址')
  } catch (error) {
    throw new Error(`无效的地址格式: ${(error as Error).message}`)
  }
}

// ========================
// 数据转换函数
// ========================

/**
 * 将数据转换为 PermitDetails 格式
 */
export function toPermitDetails(data: unknown): PermitDetails {
  if (!data || typeof data !== 'object') {
    throw new Error('无效的 PermitDetails 数据')
  }

  const details = data as Partial<PermitDetails>

  // 使用 assertField 验证字段类型
  const token = assertField(details, 'token', 'string') as string
  const amount = assertField(details, 'amount', 'string') as string
  const expiration = assertField(details, 'expiration', 'string') as string
  const nonce = assertField(details, 'nonce', 'string') as string

  return {
    token: validateAddress(token, 'token'),
    amount: BigInt(amount),
    expiration: BigInt(expiration),
    nonce: toBigIntAndValidateUint48(nonce, 'nonce'),
  }
}

/**
 * 将数据转换为 PermitSingle 格式
 */
export function toPermitSingle(data: unknown): PermitSingle {
  if (!data || typeof data !== 'object') {
    throw new Error('无效的 PermitSingle 数据')
  }

  const permit = data as Partial<PermitSingle>

  return {
    details: toPermitDetails(permit.details),
    spender: validateAddress(permit.spender, 'spender'),
    sigDeadline: BigInt(permit.sigDeadline ?? 0),
  }
}

/**
 * 将数据转换为 EnhancedPermitSingle 格式
 */
export function toEnhancedPermitSingle(data: unknown, chainId?: number): EnhancedPermitSingle {
  const permit = toPermitSingle(data)

  if (typeof chainId !== 'number' || chainId <= 0) {
    throw new Error('无效的 chainId')
  }

  return {
    ...permit,
    chainId,
  }
}

// ========================
// 序列化函数
// ========================

/**
 * 序列化 PermitSingle 数据
 */
export function serializePermit(
  permit: PermitSingle | EnhancedPermitSingle,
): SerializablePermitSingle {
  return {
    details: {
      token: permit.details.token,
      amount: permit.details.amount.toString(),
      expiration: permit.details.expiration.toString(),
      nonce: permit.details.nonce.toString(),
    },
    spender: permit.spender,
    sigDeadline: permit.sigDeadline.toString(),
    chainId: 'chainId' in permit ? permit.chainId ?? 1 : 1,
  }
}

/**
 * 反序列化 PermitSingle 数据
 */
export function deserializePermit(data: unknown): PermitSingle {
  if (!data || typeof data !== 'object') {
    throw new Error('无效的序列化数据')
  }

  const serialized = data as SerializablePermitSingle

  if (!serialized.details || typeof serialized.details !== 'object') {
    throw new Error('无效的 details 字段')
  }

  return {
    details: {
      token: validateAddress(serialized.details.token, 'token'),
      amount: BigInt(serialized.details.amount),
      expiration: BigInt(serialized.details.expiration),
      nonce: BigInt(serialized.details.nonce),
    },
    spender: validateAddress(serialized.spender, 'spender'),
    sigDeadline: BigInt(serialized.sigDeadline),
  }
}

/**
 * Restore {@link EnhancedPermitSingle} from wire {@link SerializablePermitSingle}.
 * Prefers embedded `chainId`; optional override must match when both are present.
 */
export function deserializeEnhancedPermit(
  data: unknown,
  chainIdOverride?: number,
): EnhancedPermitSingle {
  if (!data || typeof data !== 'object') {
    throw new Error('无效的序列化数据')
  }
  const serialized = data as SerializablePermitSingle
  const chainId =
    typeof chainIdOverride === 'number' && chainIdOverride > 0
      ? chainIdOverride
      : serialized.chainId
  if (typeof chainId !== 'number' || chainId <= 0) {
    throw new Error('无效的 chainId')
  }
  if (
    typeof serialized.chainId === 'number' &&
    serialized.chainId > 0 &&
    serialized.chainId !== chainId
  ) {
    throw new Error('permitData.chainId must match top-level chainId')
  }
  return toEnhancedPermitSingle(serialized, chainId)
}

/**
 * Build POST /api/permit2/submit body from wire {@link SerializablePermitSingle}.
 * Shared by {@link buildPermitSubmissionRequest} and production `submitPermit2`.
 */
export function toPermit2SubmitWirePayload(args: {
  signature: Hash
  serializedPermit: SerializablePermitSingle
  from: Address
  chainId: number
}): PermitSubmissionRequest {
  const { signature, serializedPermit, from, chainId } = args
  return {
    signature,
    permitData: {
      details: {
        token: serializedPermit.details.token,
        amount: String(serializedPermit.details.amount),
        expiration: String(serializedPermit.details.expiration),
        nonce: String(serializedPermit.details.nonce),
      },
      spender: serializedPermit.spender,
      sigDeadline: String(serializedPermit.sigDeadline),
      chainId: serializedPermit.chainId ?? chainId,
    },
    from,
    chainId,
  }
}

/**
 * Build POST /api/permit2/submit body from in-memory EnhancedPermitSingle.
 * Wire `permitData` matches backend `Permit2SerializedPermitSchema` and `submitPermit2`.
 */
export function buildPermitSubmissionRequest(
  signature: Hash,
  permit: EnhancedPermitSingle,
  from: Address,
): PermitSubmissionRequest {
  return toPermit2SubmitWirePayload({
    signature,
    serializedPermit: serializePermit(permit),
    from,
    chainId: permit.chainId,
  })
}

// ========================
// 链上交互函数
// ========================

/**
 * 获取链上当前 nonce
 */
export async function getPermit2Nonce(
  publicClient: PublicClient,
  owner: Address,
  token: Address,
  spender: Address,
  chainId: number,
): Promise<bigint> {
  const permit2Address = getPermit2Address(chainId)

  try {
    // 使用 allowance 函数代替 nonces 函数
    const allowanceData = await publicClient.readContract({
      address: permit2Address,
      abi: PERMIT2_ABI,
      functionName: 'allowance',
      args: [owner, token, spender],
    })

    // allowance 返回一个对象，我们提取其中的 nonce 字段
    return BigInt(allowanceData.nonce)
  } catch (error) {
    getLogger().debug('permit2', 'getPermit2Nonce', '获取 nonce 失败:', error)
    getLogger().debug('permit2', 'getPermit2Nonce', '调用参数:', {
      permit2Address,
      owner,
      token,
      spender,
      chainId,
    })
    // 如果失败，返回默认值 0
    getLogger().debug('permit2', 'getPermit2Nonce', '使用默认 nonce 值 0')
    return 0n
  }
}

/**
 * 更新链上 nonce
 */
export async function updatePermit2Nonce(
  publicClient: PublicClient,
  walletClient: WalletClient,
  owner: Address,
  token: Address,
  spender: Address,
  nonce: bigint,
  chainId: number,
): Promise<void> {
  const permit2Address = getPermit2Address(chainId)

  try {
    // 使用 allowance 函数获取当前的 nonce 值
    const allowanceData = await publicClient.readContract({
      address: permit2Address,
      abi: PERMIT2_ABI,
      functionName: 'allowance',
      args: [owner, token, spender],
    })

    const currentNonce = BigInt(allowanceData.nonce)

    // 验证 nonce 值是否有效
    if (currentNonce >= nonce) {
      getLogger().debug(
        'permit2',
        'updatePermit2Nonce',
        '无效的 nonce 值：当前 nonce 已经大于或等于要更新的值',
        {
          currentNonce: currentNonce.toString(),
          newNonce: nonce.toString(),
        },
      )
      return // 静默失败，不抛出错误
    }

    // 验证合约是否已部署
    const code = await publicClient.getCode({ address: permit2Address })
    if (!code || code === '0x') {
      throw new Error('Permit2 合约未部署')
    }

    // 调用 invalidateNonces 函数更新 nonce
    // 确保 nonce 值是有效的 uint48 类型
    validateUint48(nonce, 'nonce')

    await walletClient.writeContract({
      address: permit2Address,
      abi: PERMIT2_ABI,
      functionName: 'invalidateNonces',
      args: [token, spender, Number(nonce)], // 将 bigint 转换为 number
      chain: null,
      account: owner,
    })

    getLogger().debug('permit2', 'updatePermit2Nonce', '成功更新 nonce:', {
      token,
      spender,
      oldNonce: currentNonce.toString(),
      newNonce: nonce.toString(),
    })
  } catch (error) {
    getLogger().debug('permit2', 'updatePermit2Nonce', '更新 nonce 失败:', error)
    getLogger().debug('permit2', 'updatePermit2Nonce', '调用参数:', {
      permit2Address,
      owner,
      token,
      spender,
      nonce: nonce.toString(),
      chainId,
    })
    throw error
  }
}

/**
 * 提交 Permit 签名（wire body = {@link PermitSubmissionRequest} / backend schema）。
 * Prefer {@link buildPermitSubmissionRequest} from EnhancedPermitSingle so bigint never hits JSON.
 */
export async function submitPermitSignature(
  data: PermitSubmissionRequest,
  csrfToken: string,
): Promise<PermitSubmissionResponse> {
  const wireBody = toPermit2SubmitWirePayload({
    signature: data.signature,
    serializedPermit: data.permitData,
    from: data.from,
    chainId: data.chainId,
  })

  const response = await fetch('/api/permit2/submit', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      [CSRF_HEADER_NAME]: csrfToken,
    },
    body: JSON.stringify(wireBody),
  })

  if (!response.ok) {
    throw new Error('提交失败')
  }

  const result = await response.json()

  return {
    txHash: result.txHash as Hash,
    status: result.status,
    processedAt: Date.now(),
  }
}

/**
 * 验证链上时间
 */
export async function validateChainTime(
  permit: PermitSingle,
  publicClient: PublicClient,
): Promise<boolean> {
  const now = await publicClient.getBlockNumber()
  const block = await publicClient.getBlock({ blockNumber: now })

  return block.timestamp <= permit.sigDeadline
}

/**
 * 生成 Permit 数据
 */
export function generatePermit(
  token: Address,
  spender: Address,
  amount: bigint,
  options: {
    nonce?: bigint
    expirationSeconds?: number
    sigDeadlineSeconds?: number
    chainId: number
  },
): EnhancedPermitSingle {
  const now = getCurrentTimestamp()
  const expirationSeconds = options.expirationSeconds ?? PERMIT2_CONSTANTS.DEFAULT_EXPIRATION
  const sigDeadlineSeconds = options.sigDeadlineSeconds ?? PERMIT2_CONSTANTS.DEFAULT_SIG_DEADLINE

  const permit: EnhancedPermitSingle = {
    details: {
      token,
      amount,
      expiration: now + BigInt(expirationSeconds),
      nonce: options.nonce ?? 0n,
    },
    spender,
    sigDeadline: now + BigInt(sigDeadlineSeconds),
    chainId: options.chainId,
  }

  return permit
}

/**
 * 断言字段类型
 */
function assertField<T extends 'string' | 'bigint' | 'number' | 'object'>(
  obj: Record<string, unknown>,
  field: string,
  expectedType: T,
): unknown {
  const value = obj[field]

  if (value === undefined) {
    throw new Error(`缺少 ${field} 字段`)
  }

  if (expectedType === 'string' && typeof value !== 'string') {
    throw new Error(`${field} 必须是字符串`)
  }

  if (expectedType === 'bigint' && typeof value !== 'bigint') {
    throw new Error(`${field} 必须是 bigint`)
  }

  if (expectedType === 'number' && typeof value !== 'number') {
    throw new Error(`${field} 必须是数字`)
  }

  if (expectedType === 'object' && typeof value !== 'object') {
    throw new Error(`${field} 必须是对象`)
  }

  return value
}

/**
 * 转换为 bigint
 */
function toBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') {
    return value
  }

  if (typeof value === 'string') {
    try {
      return BigInt(value)
    } catch {
      throw new Error('无效的 bigint 字符串')
    }
  }

  if (typeof value === 'number') {
    return BigInt(value)
  }

  throw new Error('无法转换为 bigint')
}

/**
 * 转换为 bigint 并验证 uint48 范围
 */
function toBigIntAndValidateUint48(value: unknown, fieldName: string): bigint {
  const result = toBigInt(value)
  validateUint48(result, fieldName)
  return result
}

/**
 * 将 bigint 转换为字符串
 */
export function bigintToString(value: bigint): string {
  return value.toString()
}
