/**
 * 数学计算工具函数
 * 🎯 提供统一的数学计算功能，确保整个系统计算逻辑一致
 */

/**
 * 生成随机整数（含最小值和最大值）
 * @param min 最小值
 * @param max 最大值
 * @returns 随机整数
 * @example
 * generateRandomInt(100, 10000) // 返回 [100, 10000] 范围内的随机整数
 */
export function generateRandomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min
}

/**
 * 生成随机交易数量
 * @param poolType 池类型 ('v2' | 'v3' | 'v4')
 * @returns 随机交易数量
 */
export function generateRandomTxCount(poolType: 'v2' | 'v3' | 'v4' = 'v3'): number {
  switch (poolType) {
    case 'v2':
      return generateRandomInt(200, 20000) // V2 交易量通常更高
    case 'v3':
      return generateRandomInt(100, 10000) // V3 交易量中等
    case 'v4':
      return generateRandomInt(50, 5000) // V4 交易量较低（新协议）
    default:
      return generateRandomInt(100, 10000)
  }
}

/**
 * 计算平方根
 * @param value 输入值
 * @returns 平方根
 */
export function calculateSqrt(value: number): number {
  return Math.sqrt(value)
}

/**
 * 计算 V2 池的 reserve（基于恒定乘积公式）
 * @param tvl 总锁仓价值
 * @param tokenPrice 代币价格
 * @returns { reserve0, reserve1 }
 */
export function calculateV2Reserves(
  tvl: number,
  tokenPrice: number
): {
  reserve0: number
  reserve1: number
} {
  // x * y = k (恒定乘积公式)
  // x * tokenPrice = tvl
  // y = tvl / tokenPrice
  const reserve0 = calculateSqrt(tvl / tokenPrice)
  const reserve1 = calculateSqrt(tvl * tokenPrice)
  return { reserve0, reserve1 }
}

/**
 * 生成以太坊地址格式的字符串
 * @param index 索引（用于生成唯一地址）
 * @param offset 偏移量（不同类型池使用不同偏移）
 * @returns 以太坊地址格式字符串 (0x + 40位十六进制)
 * @example
 * generateMockAddress(0, 1000) // "0x00000000000000000000000000000000000003e8"
 * generateMockAddress(1, 2000) // "0x00000000000000000000000000000000000007d1"
 */
export function generateMockAddress(index: number, offset: number = 0): string {
  return `0x${(index + offset).toString(16).padStart(40, '0')}`
}

/**
 * 池地址偏移量常量（确保不同类型的池地址不冲突）
 */
export const POOL_ADDRESS_OFFSET = {
  V3: 1000, // V3 池从 0x...03e8 开始
  V4: 2000, // V4 池从 0x...07d0 开始
  V2: 3000, // V2 池从 0x...0bb8 开始
} as const

/**
 * 生成 V3 池地址
 * @param index 索引
 * @returns V3 池地址
 */
export function generateV3PoolAddress(index: number): string {
  return generateMockAddress(index, POOL_ADDRESS_OFFSET.V3)
}

/**
 * 生成 V4 池地址
 * @param index 索引
 * @returns V4 池地址
 */
export function generateV4PoolAddress(index: number): string {
  return generateMockAddress(index, POOL_ADDRESS_OFFSET.V4)
}

/**
 * 生成 V2 交易对地址
 * @param index 索引
 * @returns V2 交易对地址
 */
export function generateV2PairAddress(index: number): string {
  return generateMockAddress(index, POOL_ADDRESS_OFFSET.V2)
}

/**
 * 安全的数字转换（避免 NaN）
 * @param value 输入值
 * @param defaultValue 默认值（如果转换失败）
 * @returns 转换后的数字
 */
export function safeToNumber(value: unknown, defaultValue: number = 0): number {
  const num = Number(value)
  return isNaN(num) ? defaultValue : num
}

/**
 * 计算默认 volume（基于 TVL 的百分比）
 * @param tvl 总锁仓价值
 * @param percentage 百分比（默认 10%）
 * @returns 24小时交易量
 */
export function calculateDefaultVolume(tvl: number, percentage: number = 0.1): number {
  return tvl * percentage
}

/**
 * 计算 token supply（基于 TVL 和价格）
 * @param tvl 总锁仓价值
 * @param tokenPrice 代币价格
 * @returns token supply
 */
export function calculateTokenSupply(tvl: number, tokenPrice: number): number {
  return tvl / tokenPrice
}

/**
 * 格式化为字符串（保留指定小数位）
 * @param value 数值
 * @param decimals 小数位数（默认18位，符合以太坊标准）
 * @returns 字符串格式的数值，保留指定小数位
 * @example
 * formatToString(123.456789, 2) // "123.46"
 * formatToString(123.456789, 18) // "123.456789000000000000"
 * formatToString(123, 2) // "123.00"
 */
export function formatToString(value: number, decimals: number = 18): string {
  // 处理特殊值
  if (!Number.isFinite(value)) {
    return value.toString()
  }

  // 限制小数位数范围（0-100）
  const validDecimals = Math.max(0, Math.min(100, Math.floor(decimals)))

  // 使用 toFixed 保留指定小数位
  return value.toFixed(validDecimals)
}

/**
 * 生成池 ID
 * @param poolType 池类型
 * @param chain 链
 * @param token0Address token0 地址
 * @param token1Address token1 地址
 * @returns 池 ID
 */
/**
 * Generate pool id with canonical token order (token0 < token1 by address lowercase).
 * Same (A,B) and (B,A) produce the same id.
 */
export function generatePoolId(
  poolType: 'v2' | 'v3' | 'v4',
  chain: string,
  token0Address: string,
  token1Address: string
): string {
  const t0 = token0Address.toLowerCase()
  const t1 = token1Address.toLowerCase()
  const [a, b] = t0 < t1 ? [t0, t1] : [t1, t0]
  return `${poolType}pool:${chain}:${a}:${b}`
}

/**
 * 生成 Amount ID
 * @param chain 链
 * @param type 类型（tvl, volume等）
 * @param poolType 池类型
 * @param index 索引
 * @returns Amount ID
 */
export function generateAmountId(chain: string, type: string, poolType: string, index: number): string {
  return `amount:${chain}:${type}:${poolType}:${index}`
}

/**
 * 生成随机流动性值
 * @param poolType 池类型 ('v2' | 'v3' | 'v4')
 * @returns 随机流动性值
 */
export function generateRandomLiquidity(poolType: 'v2' | 'v3' | 'v4' = 'v3'): number {
  switch (poolType) {
    case 'v2':
      return generateRandomInt(5000000, 50000000) // V2 流动性通常较高
    case 'v3':
      return generateRandomInt(1000000, 10000000) // V3 流动性中等
    case 'v4':
      return generateRandomInt(500000, 5000000) // V4 流动性较低（新协议）
    default:
      return generateRandomInt(1000000, 10000000)
  }
}

/**
 * 生成随机交易量（24小时）
 * @param poolType 池类型 ('v2' | 'v3' | 'v4')
 * @returns 随机交易量
 */
export function generateRandomVolume24h(poolType: 'v2' | 'v3' | 'v4' = 'v3'): number {
  switch (poolType) {
    case 'v2':
      return generateRandomInt(500000, 5000000) // V2 交易量较高
    case 'v3':
      return generateRandomInt(200000, 2000000) // V3 交易量中等
    case 'v4':
      return generateRandomInt(100000, 1000000) // V4 交易量较低
    default:
      return generateRandomInt(200000, 2000000)
  }
}

/**
 * 生成随机交易量（30天）
 * @param poolType 池类型 ('v2' | 'v3' | 'v4')
 * @returns 随机交易量（30天）
 */
export function generateRandomVolume30d(poolType: 'v2' | 'v3' | 'v4' = 'v3'): number {
  return generateRandomVolume24h(poolType) * generateRandomInt(25, 35) // 约25-35倍的24小时量
}

/**
 * 生成随机总流动性（TVL）
 * @param poolType 池类型 ('v2' | 'v3' | 'v4')
 * @returns 随机总流动性
 */
export function generateRandomTotalLiquidity(poolType: 'v2' | 'v3' | 'v4' = 'v3'): number {
  switch (poolType) {
    case 'v2':
      return generateRandomInt(2000000, 20000000) // V2 TVL较高
    case 'v3':
      return generateRandomInt(1000000, 10000000) // V3 TVL中等
    case 'v4':
      return generateRandomInt(500000, 5000000) // V4 TVL较低
    default:
      return generateRandomInt(1000000, 10000000)
  }
}

/**
 * 生成随机 tick 值
 * @returns 随机 tick 值
 */
export function generateRandomTick(): number {
  return generateRandomInt(-887272, 887272) // Uniswap V3/V4 的 tick 范围
}

/**
 * 生成随机 sqrtPrice
 * @returns 随机 sqrtPrice
 */
export function generateRandomSqrtPrice(): number {
  return generateRandomInt(1000000, 10000000)
}

/**
 * 生成随机 reserve 值（用于V2）
 * @returns 随机 reserve 值
 */
export function generateRandomReserve(): number {
  return generateRandomInt(100000, 10000000)
}

/**
 * 生成随机 totalSupply 值（用于V2）
 * @returns 随机 totalSupply 值
 */
export function generateRandomTotalSupply(): number {
  return generateRandomInt(100000, 5000000)
}

/**
 * 生成随机交易哈希（64字节 = 128个十六进制字符）
 * 🎯 统一的交易哈希生成逻辑
 * @returns 以太坊交易哈希格式字符串 (0x + 64个十六进制字符)
 * @example
 * generateRandomTransactionHash() // "0x1234567890abcdef..."
 */
export function generateRandomTransactionHash(): string {
  // 使用 generateRandomInt 生成64个十六进制字符（32字节）
  let hash = '0x'
  for (let i = 0; i < 64; i++) {
    hash += generateRandomInt(0, 15).toString(16)
  }
  return hash
}

/**
 * 生成随机 token 地址（20字节 = 40个十六进制字符）
 * 🎯 统一的 token 地址生成逻辑
 * @returns 以太坊地址格式字符串 (0x + 40个十六进制字符)
 * @example
 * generateRandomTokenAddress() // "0x1234567890abcdef1234567890abcdef12345678"
 */
export function generateRandomTokenAddress(): string {
  // 使用 generateRandomInt 生成40个十六进制字符（20字节）
  let address = '0x'
  for (let i = 0; i < 40; i++) {
    address += generateRandomInt(0, 15).toString(16)
  }
  return address
}

/**
 * 字符串哈希函数（Java String hashCode 算法）
 * 🎯 生成确定性的哈希值，相同输入总是产生相同输出
 *
 * 用途：
 * - 百分比分配（如 Canary 发布、A/B 测试）
 * - 确定性随机数生成（基于 ID 或标识符）
 * - 负载均衡分配
 *
 * @param str 输入字符串
 * @returns 32位整数哈希值（非负）
 *
 * @example
 * // 用于百分比分配
 * const hash = hashString('user_12345')
 * const isInGroupA = (hash % 100) < 50  // 50% 的用户在组A
 *
 * @example
 * // 用于类型分配
 * const hash = hashString('tx_1234567_1')
 * const type = (hash % 100) < 60 ? 'SWAP' : 'ADD'
 *
 * @see server/src/graphql/resolvers/ddd-migration/MigrationStrategy.ts - isCanaryUser()
 */
export function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char // hash * 31 + char (Java String hashCode)
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash)
}

/**
 * 基于字符串生成百分比值（0-99）
 * 🎯 专门用于百分比分配场景
 *
 * @param str 输入字符串（通常是ID或标识符）
 * @param seed 可选的种子值（增加随机性）
 * @returns 0-99 之间的整数
 *
 * @example
 * const percentage = hashToPercentage('tx_123', 0)
 * if (percentage < 60) {
 *   type = 'SWAP'  // 60%
 * } else if (percentage < 85) {
 *   type = 'ADD'   // 25%
 * } else {
 *   type = 'REMOVE' // 15%
 * }
 */
export function hashToPercentage(str: string, seed: number = 0): number {
  const hash = hashString(str)
  return Math.abs((hash + seed) % 100)
}
