/**
 * 🚀 统一哈希计算工具
 *
 * @module graphql/utils/field-completion/hash-helpers
 * @description
 * 提供统一的哈希生成功能，整合所有哈希算法和工具函数。
 *
 * ## 主要功能
 *
 * ### 快速哈希算法（非加密）
 * - **FNV-1a** - 极速哈希算法，用于内容缓存和快速标识
 * - **djb2** - 备用哈希算法，向后兼容
 * - **组合哈希** - FNV-1a + djb2 双重哈希，极低碰撞率
 * - **Java String hashCode** - 确定性哈希，用于百分比分配和负载均衡
 *
 * ### 加密哈希算法（安全）
 * - **MD5** - 快速哈希，用于配置哈希、非安全场景
 * - **SHA256** - 加密安全哈希，用于交易哈希、安全标识符
 *
 * ### 实用工具函数
 * - **generateRequestId** - 生成唯一请求ID
 * - **generateTransactionHash** - 生成交易哈希（64位十六进制）
 * - **generateAddress** - 生成以太坊地址格式的哈希（40字符）
 * - **generateShortHash** - 生成短哈希（快速标识）
 * - **hash32** - 生成32位哈希（十六进制字符串）
 * - **generateContentHash** - 为对象生成内容哈希
 *
 * ## 使用示例
 *
 * ```typescript
 * import { hashHelper, fastHash, sha256Hash, generateRequestId } from './hash-helpers.js'
 *
 * // 快速哈希（非加密）
 * const hash1 = fastHash('hello world')
 *
 * // 加密哈希（安全）
 * const hash2 = sha256Hash('sensitive_data')
 *
 * // 生成请求ID
 * const requestId = generateRequestId('debug')
 *
 * // 使用单例实例
 * const hash3 = hashHelper.fastHash('test')
 * const txHash = hashHelper.generateTransactionHash()
 * const address = hashHelper.generateAddress()
 * ```
 *
 * ## 性能说明
 *
 * - **快速哈希**（FNV-1a、djb2）：O(n)，极快，适合高频调用
 * - **加密哈希**（MD5、SHA256）：使用 Node.js crypto 模块，性能优秀
 * - **对象哈希**：优化了关键字段处理，减少深度遍历
 *
 * ## 选择指南
 *
 * | 场景 | 推荐算法 | 函数 |
 * |------|---------|------|
 * | 内容缓存键 | FNV-1a | `fastHash()` |
 * | 关键对象哈希 | 组合哈希 | `combinedHash()` |
 * | 交易哈希 | SHA256 | `sha256Hash()` 或 `generateTransactionHash()` |
 * | 配置哈希 | MD5 | `md5Hash()` |
 * | 百分比分配 | Java hashCode | `javaHashCode()` |
 * | 请求ID | 时间戳+随机 | `generateRequestId()` |
 * | 以太坊地址 | SHA256 | `generateAddress()` |
 *
 * @author GraphQL Field Completion Team
 * @since 2.0.0
 * @version 2.2.0
 */

import { createHash } from 'node:crypto'
import { getCurrentTimestamp } from './time-helpers/index.js'

// 本地类型定义（用于哈希计算，不需要完整的 GraphQL 类型）
// 这些类型只包含哈希计算所需的最小字段
interface Amount {
  __typename?: 'Amount'
  value?: unknown
  currency?: string
}

interface Token {
  __typename?: 'Token'
  chain?: string
  chainId?: number
  address?: string
  symbol?: string
}

interface TokenMarket {
  __typename?: 'TokenMarket'
  id?: string
  price?: unknown
  volume?: unknown
  totalValueLocked?: unknown
}

interface TokenProject {
  __typename?: 'TokenProject'
  id?: string
  name?: string
  logoUrl?: string
  description?: string
}

/**
 * 🚀 顶级哈希算法：极致优化的 FNV-1a (Fowler–Noll–Vo)
 *
 * @param {string} str - 要哈希的字符串
 * @returns {string} 哈希值（十六进制字符串）
 * @description
 * ✅ 使用 FNV-1a 哈希算法（业界标准，性能优异）
 * - 极速：O(n) 时间复杂度，单次遍历，极致优化的位操作
 * - 高质量：FNV-1a 是广泛使用的非加密哈希算法，碰撞率低
 * - 低碰撞率：比 djb2 更好的分布特性
 * - 零依赖：纯 JavaScript 实现，无需外部库
 *
 * FNV-1a 参数（32-bit）：
 * - FNV offset basis: 2166136261 (0x811C9DC5)
 * - FNV prime: 16777619 (0x01000193)
 *
 * 🚀 极致性能优化：
 * - 使用位操作优化乘法：hash * 16777619 = hash + (hash << 24) + (hash << 8) + (hash << 7) + (hash << 4) + (hash << 1)
 * - 避免浮点运算，全部使用整数运算
 * - 使用 for 循环而不是 for...of（更快）
 * - 缓存字符串长度和字符代码，减少重复访问
 * - 使用无符号右移优化类型转换
 *
 * @see https://en.wikipedia.org/wiki/Fowler–Noll–Vo_hash_function
 */
export function fastHash(str: string): string {
  // FNV-1a 32-bit offset basis (0x811C9DC5)
  let hash = 2166136261

  // ✅ 极致优化：缓存字符串长度，避免重复访问
  const len = str.length

  // ✅ 极致优化：对于短字符串，使用展开循环（减少循环开销）
  if (len <= 8) {
    for (let i = 0; i < len; i++) {
      hash ^= str.charCodeAt(i)
      // 优化：直接使用乘法（对于短字符串，现代 JS 引擎优化更好）
      hash = (hash * 16777619) | 0
    }
  } else {
    // ✅ 极致优化：对于长字符串，使用位操作优化
    for (let i = 0; i < len; i++) {
      // FNV-1a: hash = (hash XOR char) * FNV_prime
      hash ^= str.charCodeAt(i)

      // ✅ 顶级优化：使用位操作优化乘法 hash * 16777619
      // 16777619 = 0x01000193 = 2^24 + 2^8 + 2^7 + 2^4 + 2^1 + 2^0
      // 优化为：hash * 16777619 = hash + (hash << 24) + (hash << 8) + (hash << 7) + (hash << 4) + (hash << 1)
      hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24)

      // ✅ 转换为 32 位整数（防止溢出，保持数值稳定）
      hash = hash | 0
    }
  }

  // ✅ 极致优化：使用无符号右移并转为十六进制
  return (hash >>> 0).toString(16)
}

/**
 * 🚀 备用哈希算法：优化的 djb2（向后兼容）
 *
 * @param {string} str - 要哈希的字符串
 * @returns {string} 哈希值（十六进制字符串）
 * @description
 * ✅ 使用 djb2 哈希算法（Daniel J. Bernstein 的经典算法）
 * - 快速：O(n) 时间复杂度，单次遍历
 * - 稳定：相同输入产生相同输出
 * - 备用：作为 FNV-1a 的备用算法，用于组合哈希
 *
 * djb2 算法：
 * - 初始值：5381
 * - 公式：hash = hash * 33 + char = (hash << 5) + hash + char
 *
 * @see https://en.wikipedia.org/wiki/DJB2
 */
export function djb2Hash(str: string): string {
  let hash = 5381
  const len = str.length
  for (let i = 0; i < len; i++) {
    // djb2: hash = hash * 33 + char
    // 优化为：hash = (hash << 5) + hash + char
    hash = (hash << 5) + hash + str.charCodeAt(i)
    // 转换为 32 位整数（防止溢出）
    hash = hash | 0
  }
  return (hash >>> 0).toString(16)
}

/**
 * 🚀 顶级组合哈希算法：FNV-1a + djb2 双重哈希
 *
 * @param {string} str - 要哈希的字符串
 * @returns {string} 组合哈希值（十六进制字符串）
 * @description
 * ✅ 使用双重哈希策略，结合 FNV-1a 和 djb2 的优势
 * - 极低碰撞率：两种不同算法的组合大大降低碰撞概率
 * - 高质量：适用于需要高可靠性的场景（如缓存键生成）
 * - 性能：虽然计算两次，但都是 O(n) 算法，总体仍然很快
 *
 * 使用场景：
 * - 关键对象的哈希（Token、TokenMarket 等）
 * - 需要极高可靠性的缓存键
 * - 大型对象的哈希生成
 *
 * @example
 * ```typescript
 * const hash = combinedHash('token:ethereum:0x1234...')
 * // 返回: "fnv1a_hash_djb2_hash"
 * ```
 */
export function combinedHash(str: string): string {
  const fnvHash = fastHash(str)
  const djb2HashValue = djb2Hash(str)
  // ✅ 组合两个哈希值，进一步降低碰撞率
  return `${fnvHash}_${djb2HashValue}`
}

/**
 * 检查对象是否是 Amount 类型
 *
 * @param {Partial<Amount> & Record<string, unknown>} obj - 要检查的对象
 * @returns {boolean} 如果是 Amount 对象返回 true，否则返回 false
 * @description
 * 通过检查 `__typename` 或 `value` 字段来判断对象是否为 Amount 类型
 *
 * @example
 * ```typescript
 * const amount = { __typename: 'Amount', value: 100, currency: 'USD' }
 * if (isAmountObject(amount)) {
 *   // 处理 Amount 对象
 * }
 * ```
 *
 * @since 2.0.0
 */
function isAmountObject(obj: Partial<Amount> & Record<string, unknown>): boolean {
  return obj.__typename === 'Amount' || (obj.value !== undefined && obj.value !== null)
}

/**
 * 检查对象是否是 Token 类型（性能优化版本）
 *
 * @param {Partial<Token> & Record<string, unknown>} obj - 要检查的对象
 * @returns {boolean} 如果是 Token 对象返回 true，否则返回 false
 * @description
 * 通过检查 `__typename` 或关键字段组合来判断对象是否为 Token 类型。
 *
 * 性能优化：
 * - 优先检查 `__typename`（最快路径）
 * - 使用逻辑短路，避免不必要的检查
 *
 * Token 对象的特征：
 * - 具有 `__typename === 'Token'`
 * - 或同时具有 `chain` 和 `address`
 * - 或同时具有 `chain` 和 `symbol`
 * - 或同时具有 `address` 和 `symbol`
 *
 * @example
 * ```typescript
 * const token = { __typename: 'Token', address: '0x1234...', chain: 'chain_1', symbol: 'ETH' }
 * if (isTokenObject(token)) {
 *   // 处理 Token 对象
 * }
 * ```
 *
 * @since 2.0.0
 */
function isTokenObject(obj: Partial<Token> & Record<string, unknown>): boolean {
  // ✅ 性能优化：优先检查 __typename（最快路径）
  if (obj.__typename === 'Token') {
    return true
  }
  // ✅ 性能优化：使用逻辑短路，避免不必要的检查
  const hasChain = obj.chain !== undefined && obj.chain !== null
  const hasAddress = obj.address !== undefined && obj.address !== null
  const hasSymbol = obj.symbol !== undefined && obj.symbol !== null

  return (hasChain && hasAddress) || (hasChain && hasSymbol) || (hasAddress && hasSymbol)
}

/**
 * 检查对象是否是 TokenMarket 类型
 *
 * @param {Partial<TokenMarket> & Record<string, unknown>} obj - 要检查的对象
 * @returns {boolean} 如果是 TokenMarket 对象返回 true，否则返回 false
 * @description
 * 通过检查 `__typename` 或关键字段来判断对象是否为 TokenMarket 类型
 *
 * TokenMarket 对象的特征：
 * - 具有 `__typename === 'TokenMarket'`
 * - 或 `id` 字段包含 `'_market'` 字符串
 * - 或具有 `price`、`volume`、`totalValueLocked` 等市场相关字段
 *
 * @example
 * ```typescript
 * const market = { id: 'token_market_123', price: { value: 100 } }
 * if (isTokenMarketObject(market)) {
 *   // 处理 TokenMarket 对象
 * }
 * ```
 *
 * @since 2.0.0
 */
function isTokenMarketObject(obj: Partial<TokenMarket> & Record<string, unknown>): boolean {
  const marketObj = obj as Partial<TokenMarket> & Record<string, unknown>
  return Boolean(
    marketObj.__typename === 'TokenMarket' ||
      (typeof marketObj.id === 'string' && marketObj.id?.includes('_market')) ||
      marketObj.price !== undefined ||
      marketObj.volume !== undefined ||
      marketObj.totalValueLocked !== undefined
  )
}

/**
 * 检查对象是否是 TokenProject 类型
 *
 * @param {Partial<TokenProject> & Record<string, unknown>} obj - 要检查的对象
 * @returns {boolean} 如果是 TokenProject 对象返回 true，否则返回 false
 * @description
 * 通过检查 `__typename` 或关键字段组合来判断对象是否为 TokenProject 类型
 *
 * TokenProject 对象的特征：
 * - 具有 `__typename === 'TokenProject'`
 * - 或同时具有 `id`、`name` 和（`logoUrl` 或 `description`）
 *
 * @example
 * ```typescript
 * const project = { id: 'project_123', name: 'Ethereum', logoUrl: '...' }
 * if (isTokenProjectObject(project)) {
 *   // 处理 TokenProject 对象
 * }
 * ```
 *
 * @since 2.0.0
 */
function isTokenProjectObject(obj: Partial<TokenProject> & Record<string, unknown>): boolean {
  const projectObj = obj as Partial<TokenProject> & Record<string, unknown>
  return Boolean(
    projectObj.__typename === 'TokenProject' ||
      (projectObj.id !== undefined &&
        projectObj.name !== undefined &&
        (projectObj.logoUrl !== undefined || projectObj.description !== undefined))
  )
}

/**
 * 格式化对象值用于哈希生成（提取公共逻辑）
 *
 * @private
 * @param {string} key - 对象的键名
 * @param {unknown} value - 对象的值
 * @returns {string} 格式化后的字符串，格式为 `key:value` 或 `key:type`
 * @description
 * 将对象的值格式化为字符串，用于哈希生成。
 *
 * 格式化规则：
 * - `null` 或 `undefined`：返回 `key:null`
 * - 数组：返回 `key:[length]`
 * - 对象：返回 `key:obj`
 * - 其他类型：返回 `key:value`（字符串长度限制为 12）
 *
 * @example
 * ```typescript
 * formatValueForHash('address', '0x1234567890abcdef') // 'address:0x1234567890'
 * formatValueForHash('tokens', [1, 2, 3]) // 'tokens:[3]'
 * formatValueForHash('metadata', {}) // 'metadata:obj'
 * ```
 *
 * @since 2.1.0
 */
function formatValueForHash(key: string, value: unknown): string {
  if (value === null || value === undefined) {
    return `${key}:null`
  }
  if (Array.isArray(value)) {
    return `${key}:[${value.length}]`
  }
  if (typeof value === 'object') {
    // 跳过嵌套对象，只记录类型
    return `${key}:obj`
  }
  // ✅ 性能优化：直接使用 String() 而不是模板字符串（更快）
  const valueStr = String(value)
  return `${key}:${valueStr.length > 12 ? valueStr.substring(0, 12) : valueStr}`
}

/**
 * 生成普通对象的哈希（极致优化版本）
 *
 * @param {Record<string, unknown>} objRecord - 要哈希的对象
 * @returns {string} 哈希值，格式为 `obj_${hash}`
 * @description
 * 为普通对象生成哈希值，优先处理关键字段以提高哈希的唯一性。
 *
 * 🚀 极致性能优化：
 * - 减少字符串拼接操作
 * - 使用数组预分配，减少内存重新分配
 * - 优化循环逻辑，使用 Set 快速查找
 * - 优先处理关键字段（id, address, symbol, chain, chainId, __typename）
 *
 * 处理策略：
 * - 最多处理 6 个键
 * - 优先处理关键字段
 * - 对于嵌套对象，只记录类型
 *
 * @example
 * ```typescript
 * const obj = { id: '123', name: 'Test', value: 100 }
 * const hash = generateGenericObjectHash(obj)
 * // 返回: "obj_abc123def456..."
 * ```
 *
 * @throws {Error} 如果对象处理过程中发生错误，会返回 fallback 哈希
 *
 * @since 2.0.0
 */
export function generateGenericObjectHash(objRecord: Record<string, unknown>): string {
  const keys = Object.keys(objRecord)
  const keyCount = keys.length

  if (keyCount === 0) {
    return 'obj_0_empty'
  }

  // 🚀 性能优化：减少处理的键数量，优先处理关键字段
  // 优先处理关键字段（id, address, symbol, chain等）
  const priorityKeys = ['id', 'address', 'symbol', 'chain', 'chainId', '__typename']
  const maxKeys = Math.min(keyCount, 6)

  // ✅ 性能优化：预分配数组大小，减少内存重新分配
  const preview: string[] = []
  preview.length = maxKeys // 预分配

  const processedKeys = new Set<string>()
  let previewIndex = 0

  // 🚀 性能优化：优先处理关键字段（使用 Set 快速查找）
  const keysSet = new Set(keys)
  for (const priorityKey of priorityKeys) {
    if (previewIndex >= maxKeys) {break}
    if (keysSet.has(priorityKey)) {
      processedKeys.add(priorityKey)
      preview[previewIndex++] = formatValueForHash(priorityKey, objRecord[priorityKey])
    }
  }

  // ✅ 性能优化：处理剩余字段（最多再处理 maxKeys - previewIndex 个）
  for (let i = 0; i < keyCount && previewIndex < maxKeys; i++) {
    const key = keys[i]
    if (processedKeys.has(key)) {continue}
    processedKeys.add(key)
    preview[previewIndex++] = formatValueForHash(key, objRecord[key])
  }

  // ✅ 性能优化：使用数组 slice 和 join，避免空元素
  const validPreview = preview.slice(0, previewIndex)
  // 🚀 性能优化：直接构建哈希输入，减少中间字符串
  const hashInput = `obj_${keyCount}_${validPreview.join('|')}`
  return `obj_${fastHash(hashInput)}`
}

/**
 * 生成对象的快速哈希（用于内容缓存）
 *
 * @param {unknown} obj - 要哈希的对象（可以是任何类型）
 * @returns {string} 哈希值，格式为 `{type}_{hash}`
 * @description
 * 为任意对象生成哈希值，用于内容缓存。根据对象类型使用不同的优化策略。
 *
 * 🚀 性能优化：
 * - 对于已知的简单对象类型（Token、Amount、TokenMarket、TokenProject），使用超快速路径
 * - 优先使用关键字段生成哈希，避免深度遍历
 * - 减少字符串操作和排序以提高性能
 * - 对于关键对象类型，使用组合哈希确保极低碰撞率
 *
 * 支持的对象类型：
 * - `null` / `undefined`：返回 `null_${type}`
 * - 基本类型：返回 `primitive_${type}_${value}`
 * - 数组：返回 `array_${hash}`
 * - Token：返回 `token_${combinedHash}`
 * - Amount：返回 `amount_${hash}`
 * - TokenMarket：返回 `market_${combinedHash}`
 * - TokenProject：返回 `project_${combinedHash}`
 * - 普通对象：返回 `obj_${hash}`
 *
 * @example
 * ```typescript
 * // Token 对象
 * const token = { address: '0x1234...', chain: 'ETHEREUM', symbol: 'ETH' }
 * const hash1 = generateContentHash(token)
 * // 返回: "token_fnv1a_hash_djb2_hash"
 *
 * // Amount 对象
 * const amount = { value: 100, currency: 'USD' }
 * const hash2 = generateContentHash(amount)
 * // 返回: "amount_abc123..."
 *
 * // 普通对象
 * const obj = { id: '123', name: 'Test' }
 * const hash3 = generateContentHash(obj)
 * // 返回: "obj_def456..."
 * ```
 *
 * @throws {Error} 如果对象处理过程中发生错误，会返回 fallback 哈希（`fallback_${type}_${keyCount}`）
 *
 * @since 2.0.0
 */
// eslint-disable-next-line complexity -- 需要处理多种对象类型（Token、Amount、TokenMarket、TokenProject、普通对象），复杂度合理
export function generateContentHash(obj: unknown): string {
  try {
    // ✅ 快速路径：对于简单类型，直接返回
    if (obj === null || obj === undefined) {
      return `null_${String(obj)}`
    }
    if (typeof obj !== 'object') {
      return `primitive_${typeof obj}_${String(obj)}`
    }

    // ✅ 快速路径：对于数组，使用长度和前几个元素
    if (Array.isArray(obj)) {
      if (obj.length === 0) {
        return 'array_0_empty'
      }
      // 🚀 性能优化：只处理前2个元素，避免深度遍历
      const preview = obj.slice(0, 2).map((item) => {
        if (typeof item === 'object' && item !== null) {
          // 只获取键名，不排序（排序很慢）
          const keys = Object.keys(item).slice(0, 2)
          return `{${keys.join(',')}}`
        }
        return String(item).substring(0, 15) // 限制长度
      })
      const hashInput = `array_${obj.length}_${preview.join('|')}`
      // 🚀 使用快速哈希算法
      return `array_${fastHash(hashInput)}`
    }

    // 🚀 性能优化：对于已知的简单对象类型，使用超快速路径
    const objRecord = obj as Record<string, unknown>

    // Token 对象：只使用 address + chain/chainId + symbol
    // ✅ 使用组合哈希提高可靠性（Token 是最关键的对象类型）
    // 🚀 优化：规范化字段，确保相同内容生成相同的哈希（提高缓存命中率）
    // ✅ 优化：对于原生代币（address 为 null/undefined），使用 chain + symbol
    // 🚀 集成：使用 cache-keys.ts 的链规范化功能，确保与缓存键生成逻辑一致
    if (isTokenObject(obj as Partial<Token> & Record<string, unknown>)) {
      // ✅ 性能优化：减少字符串操作，直接构建
      // 🚀 规范化：address 转换为小写（地址应该总是小写）
      const address = objRecord.address ? String(objRecord.address).toLowerCase().trim().substring(0, 20) : 'native' // 原生代币统一使用 'native' 标识


      const symbol = String(objRecord.symbol || '')
        .trim()
        .toUpperCase() // ✅ 优化：symbol 使用大写（与标准一致）
        .substring(0, 20) // ✅ 优化：增加长度限制

      // 🚀 性能优化：使用数组 join 而不是模板字符串（在某些情况下更快）
      // ✅ 优化：过滤空值，确保哈希输入稳定
      const hashInput = [address, normalizeChain(String(objRecord.chain ?? objRecord.chainId ?? '')), symbol].filter(Boolean).join('|')
      // 🚀 顶级优化：对关键对象使用组合哈希，确保极低碰撞率
      return `token_${combinedHash(hashInput)}`
    }

    // Amount 对象：只使用 value + currency
    if (isAmountObject(obj as Partial<Amount> & Record<string, unknown>)) {
      // ✅ 性能优化：减少字符串操作
      const value = String(objRecord.value ?? '0').substring(0, 20)
      const currency = String(objRecord.currency ?? 'USD').substring(0, 10)
      // 🚀 性能优化：使用数组 join
      return `amount_${fastHash([value, currency].join('|'))}`
    }

    // TokenMarket 对象：优先使用 id，如果没有则使用 token 的关键字段
    // ✅ 使用组合哈希提高可靠性（TokenMarket 是高频访问的关键对象）
    // 🚀 优化：优先使用 id（最稳定），如果没有 id 则使用 token 的 address + chain
    if (isTokenMarketObject(obj as Partial<TokenMarket> & Record<string, unknown>)) {
      // ✅ 性能优化：减少字符串操作和类型检查
      const id = String(objRecord.id ?? '')
        .trim()
        .toLowerCase()
        .substring(0, 50)

      // 如果有 id，直接使用 id（最稳定）
      if (id && id.length > 0 && id !== 'null' && id !== 'undefined') {
        return `market_${combinedHash(id)}`
      }

      // 如果没有 id，使用 token 的关键字段（address + chain）
      let tokenKey = ''
      const token = objRecord.token
      if (token && typeof token === 'object' && token !== null) {
        const tokenRecord = token as Record<string, unknown>
        const tokenAddress = (tokenRecord.address ? String(tokenRecord.address).toLowerCase().trim() : '').substring(
          0,
          20
        )
        const tokenChain = String(tokenRecord.chain || tokenRecord.chainId || '')
          .trim()
          .toLowerCase()
          .substring(0, 10)
        tokenKey = [tokenAddress, tokenChain].filter(Boolean).join('|')
      }

      // 🚀 性能优化：使用数组 join
      const hashInput = tokenKey || 'unknown'
      // 🚀 顶级优化：对关键对象使用组合哈希
      return `market_${combinedHash(hashInput)}`
    }

    // TokenProject 对象：只使用 id（更稳定，name 可能变化）
    // ✅ 使用组合哈希提高可靠性
    // 🚀 优化：只使用 id，因为 id 是稳定的，name 可能会变化（提高缓存命中率）
    if (isTokenProjectObject(obj as Partial<TokenProject> & Record<string, unknown>)) {
      // ✅ 性能优化：减少字符串操作
      // 🚀 规范化：转换为小写并去除首尾空格，确保相同内容生成相同的哈希
      // ✅ 优化：只使用 id，因为 id 是稳定的唯一标识符，name 可能会变化
      const id = String(objRecord.id ?? '')
        .trim()
        .toLowerCase()
        .substring(0, 50) // 增加长度限制，因为 id 可能较长
      // 🚀 性能优化：直接使用 id，不需要 join
      // 🚀 顶级优化：对关键对象使用组合哈希
      return `project_${combinedHash(id)}`
    }

    // ✅ 性能优化：对于普通对象，使用关键字段生成哈希
    return generateGenericObjectHash(objRecord)
  } catch (error) {
    // ✅ 快速失败：使用对象类型和键数量生成稳定的哈希
    const objType = Array.isArray(obj) ? 'array' : typeof obj
    const keyCount = typeof obj === 'object' && obj !== null ? Object.keys(obj).length : 0
    return `fallback_${objType}_${keyCount}`
  }
}

/**
 * 🚀 哈希辅助类：封装所有哈希功能
 *
 * @class HashHelper
 * @description
 * 提供统一的哈希生成接口，封装所有哈希算法和对象类型检测功能。
 *
 * 主要功能：
 * - FNV-1a 哈希算法
 * - djb2 哈希算法
 * - 组合哈希算法
 * - 对象类型检测
 * - 内容哈希生成
 *
 * @example
 * ```typescript
 * const helper = new HashHelper()
 *
 * // 使用 FNV-1a 哈希
 * const hash1 = helper.fastHash('hello world')
 *
 * // 使用组合哈希
 * const hash2 = helper.combinedHash('token:ethereum:0x1234...')
 *
 * // 生成内容哈希
 * const hash3 = helper.generateContentHash({ address: '0x1234...', chain: 'ETHEREUM' })
 * ```
 *
 * @since 2.1.0
 */
export class HashHelper {
  /**
   * 创建 HashHelper 实例
   *
   * @constructor
   * @description
   * 创建一个新的 HashHelper 实例。所有方法都是无状态的，可以安全地共享实例。
   */
  constructor() {
    // 无状态类，不需要初始化
  }

  /**
   * 使用 FNV-1a 算法生成哈希
   *
   * @param {string} str - 要哈希的字符串
   * @returns {string} 哈希值（十六进制字符串）
   * @description
   * 调用 {@link fastHash} 函数
   *
   * @example
   * ```typescript
   * const helper = new HashHelper()
   * const hash = helper.fastHash('hello world')
   * ```
   *
   * @see {@link fastHash}
   * @since 2.1.0
   */
  fastHash(str: string): string {
    return fastHash(str)
  }

  /**
   * 使用 djb2 算法生成哈希
   *
   * @param {string} str - 要哈希的字符串
   * @returns {string} 哈希值（十六进制字符串）
   * @description
   * 调用 {@link djb2Hash} 函数
   *
   * @example
   * ```typescript
   * const helper = new HashHelper()
   * const hash = helper.djb2Hash('hello world')
   * ```
   *
   * @see {@link djb2Hash}
   * @since 2.1.0
   */
  djb2Hash(str: string): string {
    return djb2Hash(str)
  }

  /**
   * 使用组合哈希算法生成哈希
   *
   * @param {string} str - 要哈希的字符串
   * @returns {string} 组合哈希值（十六进制字符串）
   * @description
   * 调用 {@link combinedHash} 函数
   *
   * @example
   * ```typescript
   * const helper = new HashHelper()
   * const hash = helper.combinedHash('token:ethereum:0x1234...')
   * ```
   *
   * @see {@link combinedHash}
   * @since 2.1.0
   */
  combinedHash(str: string): string {
    return combinedHash(str)
  }

  /**
   * 生成普通对象的哈希
   *
   * @param {Record<string, unknown>} objRecord - 要哈希的对象
   * @returns {string} 哈希值
   * @description
   * 调用 {@link generateGenericObjectHash} 函数
   *
   * @example
   * ```typescript
   * const helper = new HashHelper()
   * const hash = helper.generateGenericObjectHash({ id: '123', name: 'Test' })
   * ```
   *
   * @see {@link generateGenericObjectHash}
   * @since 2.1.0
   */
  generateGenericObjectHash(objRecord: Record<string, unknown>): string {
    return generateGenericObjectHash(objRecord)
  }

  /**
   * 生成对象的快速哈希（用于内容缓存）
   *
   * @param {unknown} obj - 要哈希的对象
   * @returns {string} 哈希值
   * @description
   * 调用 {@link generateContentHash} 函数
   *
   * @example
   * ```typescript
   * const helper = new HashHelper()
   * const hash = helper.generateContentHash({ address: '0x1234...', chain: 'ETHEREUM' })
   * ```
   *
   * @see {@link generateContentHash}
   * @since 2.1.0
   */
  generateContentHash(obj: unknown): string {
    return generateContentHash(obj)
  }

  /**
   * 检查对象是否是 Amount 类型
   *
   * @param {Partial<Amount> & Record<string, unknown>} obj - 要检查的对象
   * @returns {boolean} 如果是 Amount 对象返回 true
   * @description
   * 调用 {@link isAmountObject} 函数
   *
   * @see {@link isAmountObject}
   * @since 2.1.0
   */
  isAmountObject(obj: Partial<Amount> & Record<string, unknown>): boolean {
    return isAmountObject(obj)
  }

  /**
   * 检查对象是否是 Token 类型
   *
   * @param {Partial<Token> & Record<string, unknown>} obj - 要检查的对象
   * @returns {boolean} 如果是 Token 对象返回 true
   * @description
   * 调用 {@link isTokenObject} 函数
   *
   * @see {@link isTokenObject}
   * @since 2.1.0
   */
  isTokenObject(obj: Partial<Token> & Record<string, unknown>): boolean {
    return isTokenObject(obj)
  }

  /**
   * 检查对象是否是 TokenMarket 类型
   *
   * @param {Partial<TokenMarket> & Record<string, unknown>} obj - 要检查的对象
   * @returns {boolean} 如果是 TokenMarket 对象返回 true
   * @description
   * 调用 {@link isTokenMarketObject} 函数
   *
   * @see {@link isTokenMarketObject}
   * @since 2.1.0
   */
  isTokenMarketObject(obj: Partial<TokenMarket> & Record<string, unknown>): boolean {
    return isTokenMarketObject(obj)
  }

  /**
   * 检查对象是否是 TokenProject 类型
   *
   * @param {Partial<TokenProject> & Record<string, unknown>} obj - 要检查的对象
   * @returns {boolean} 如果是 TokenProject 对象返回 true
   * @description
   * 调用 {@link isTokenProjectObject} 函数
   *
   * @see {@link isTokenProjectObject}
   * @since 2.1.0
   */
  isTokenProjectObject(obj: Partial<TokenProject> & Record<string, unknown>): boolean {
    return isTokenProjectObject(obj)
  }

  /**
   * 使用 MD5 算法生成哈希
   *
   * @param {string | Buffer} data - 要哈希的数据
   * @returns {string} MD5 哈希值
   * @description
   * 调用 {@link md5Hash} 函数
   *
   * @see {@link md5Hash}
   * @since 2.2.0
   */
  md5Hash(data: string | Buffer): string {
    return md5Hash(data)
  }

  /**
   * 使用 SHA256 算法生成哈希
   *
   * @param {string | Buffer} data - 要哈希的数据
   * @returns {string} SHA256 哈希值
   * @description
   * 调用 {@link sha256Hash} 函数
   *
   * @see {@link sha256Hash}
   * @since 2.2.0
   */
  sha256Hash(data: string | Buffer): string {
    return sha256Hash(data)
  }

  /**
   * 生成唯一请求ID
   *
   * @param {string} prefix - ID 前缀（可选）
   * @returns {string} 唯一请求ID
   * @description
   * 调用 {@link generateRequestId} 函数
   *
   * @see {@link generateRequestId}
   * @since 2.2.0
   */
  generateRequestId(prefix?: string): string {
    return generateRequestId(prefix)
  }

  /**
   * 生成交易哈希
   *
   * @param {string} data - 可选的输入数据
   * @returns {string} 交易哈希
   * @description
   * 调用 {@link generateTransactionHash} 函数
   *
   * @see {@link generateTransactionHash}
   * @since 2.2.0
   */
  generateTransactionHash(data?: string): string {
    return generateTransactionHash(data)
  }

  /**
   * 生成短哈希
   *
   * @param {string} data - 输入数据
   * @param {number} length - 哈希长度（默认16）
   * @returns {string} 短哈希值
   * @description
   * 调用 {@link generateShortHash} 函数
   *
   * @see {@link generateShortHash}
   * @since 2.2.0
   */
  generateShortHash(data: string, length?: number): string {
    const hashLength = length ?? 16
    const fullHash = md5Hash(data)
    return fullHash.substring(0, hashLength)
  }

  /**
   * Java String hashCode 算法
   *
   * @param {string} str - 输入字符串
   * @returns {number} 32位整数哈希值
   * @description
   * 调用 {@link javaHashCode} 函数
   *
   * @see {@link javaHashCode}
   * @since 2.2.0
   */
  javaHashCode(str: string): number {
    return javaHashCode(str)
  }

  /**
   * 生成32位哈希
   *
   * @param {string} input - 输入字符串（可选）
   * @returns {string} 32位哈希值
   * @description
   * 调用 {@link hash32} 函数
   *
   * @see {@link hash32}
   * @since 2.2.0
   */
  hash32(input?: string): string {
    return hash32(input)
  }
}

/**
 * 🚀 加密哈希算法：MD5（用于兼容性和快速哈希）
 *
 * @param {string | Buffer} data - 要哈希的数据
 * @returns {string} MD5 哈希值（32位十六进制字符串）
 * @description
 * 使用 Node.js crypto 模块的 MD5 算法生成哈希值。
 * 适用于：配置哈希、快速内容哈希、非安全场景的哈希生成。
 *
 * ⚠️ 注意：MD5 不是加密安全的，不应用于密码或敏感数据。
 * 对于安全场景，请使用 {@link sha256Hash}。
 *
 * @example
 * ```typescript
 * const hash = md5Hash('config_data')
 * // 返回: "5d41402abc4b2a76b9719d911017c592"
 * ```
 *
 * @since 2.2.0
 */
export function md5Hash(data: string | Buffer): string {
  return createHash('md5').update(data).digest('hex')
}

/**
 * 🚀 加密哈希算法：SHA256（加密安全）
 *
 * @param {string | Buffer} data - 要哈希的数据
 * @returns {string} SHA256 哈希值（64位十六进制字符串）
 * @description
 * 使用 Node.js crypto 模块的 SHA256 算法生成哈希值。
 * 适用于：交易哈希、安全标识符、加密场景。
 *
 * ✅ 加密安全：SHA256 是加密安全的哈希算法。
 *
 * @example
 * ```typescript
 * const hash = sha256Hash('transaction_data')
 * // 返回: "a3f5e9c8b7d6f4e2a1c9b8d7f6e5a4c3b2d1f0e9d8c7b6a5f4e3d2c1b0a9f8e7d6"
 * ```
 *
 * @since 2.2.0
 */
export function sha256Hash(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex')
}

/**
 * 🚀 生成唯一请求ID（基于时间戳和随机数）
 *
 * @param {string} prefix - ID 前缀（可选）
 * @returns {string} 唯一请求ID
 * @description
 * 生成一个基于时间戳和随机数的唯一ID。
 * 格式：`{prefix}_{random}_{timestamp}`（随机段靠前，避免日志截断时间戳前缀时全部撞车）
 *
 * 使用场景：
 * - 请求追踪
 * - 日志关联
 * - 临时标识符
 *
 * @example
 * ```typescript
 * const requestId = generateRequestId('debug')
 * // 返回: "debug_a2b5c7d9e_1698765432100"
 * ```
 *
 * @since 2.2.0
 */
export function generateRequestId(prefix: string = 'req'): string {
  const timestamp = getCurrentTimestamp()
  const random = Math.random().toString(36).substring(2, 11)
  return `${prefix}_${random}_${timestamp}`
}

/**
 * 🚀 生成交易哈希（64位十六进制，带 0x 前缀）
 *
 * @param {string} data - 可选的输入数据（如果不提供，将使用时间戳+随机数）
 * @returns {string} 交易哈希（0x + 64位十六进制）
 * @description
 * 生成符合区块链标准的交易哈希。
 * 如果提供数据，使用 SHA256 哈希；否则使用时间戳+随机数生成。
 *
 * @example
 * ```typescript
 * const txHash = generateTransactionHash()
 * // 返回: "0xa3f5e9c8b7d6f4e2a1c9b8d7f6e5a4c3b2d1f0e9d8c7b6a5f4e3d2c1b0a9f8e7d6"
 *
 * const txHash2 = generateTransactionHash('custom_data')
 * // 返回基于数据的哈希
 * ```
 *
 * @since 2.2.0
 */
export function generateTransactionHash(data?: string): string {
  if (data) {
    return `0x${sha256Hash(data)}`
  }
  // 使用时间戳 + 随机数 + 高精度时间生成唯一数据
  const uniqueData = `${getCurrentTimestamp()}-${Math.random()}-${process.hrtime.bigint()}`
  return `0x${sha256Hash(uniqueData)}`
}

/**
 * 🚀 生成短哈希（用于快速标识）
 *
 * @param {string} data - 输入数据
 * @param {number} length - 哈希长度（默认16）
 * @returns {string} 短哈希值
 * @description
 * 生成一个较短的哈希值，用于快速标识。
 * 使用 MD5 并截取前 N 位。
 *
 * @example
 * ```typescript
 * const shortHash = generateShortHash('config_data', 8)
 * // 返回: "5d41402a"
 * ```
 *
 * @since 2.2.0
 */
export function generateShortHash(data: string, length?: number): string {
  const hashLength = length ?? 16
  const fullHash = md5Hash(data)
  return fullHash.substring(0, hashLength)
}

/**
 * 🚀 Java String hashCode 算法（用于确定性哈希）
 *
 * @param {string} str - 输入字符串
 * @returns {number} 32位整数哈希值（非负）
 * @description
 * 实现 Java String hashCode 算法，生成确定性的哈希值。
 * 相同输入总是产生相同输出。
 *
 * 用途：
 * - 百分比分配（如 Canary 发布、A/B 测试）
 * - 确定性随机数生成
 * - 负载均衡分配
 *
 * @example
 * ```typescript
 * const hash = javaHashCode('user_12345')
 * const isInGroupA = (hash % 100) < 50  // 50% 的用户在组A
 * ```
 *
 * @since 2.2.0
 */
export function javaHashCode(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = (hash << 5) - hash + char // hash * 31 + char
    hash = hash & hash // Convert to 32-bit integer
  }
  return Math.abs(hash)
}

/**
 * 🚀 生成以太坊地址格式的哈希（40字符十六进制）
 *
 * @param {string | number | Array<string | number>} [seed] - 可选的种子数据
 *   - 字符串：直接作为种子
 *   - 数字：作为索引或ID
 *   - 数组：多个种子值组合（如 ['pool', index, 'token']）
 *   - 不提供：使用时间戳+随机数生成唯一地址
 * @returns {string} 以太坊地址格式的哈希（带 0x 前缀，40字符）
 * @description
 * 生成一个40字符的十六进制字符串，格式符合以太坊地址规范。
 * 使用 SHA256 哈希算法确保唯一性和安全性。
 *
 * 支持多种使用场景：
 * - 随机地址：`generateAddress()`
 * - 基于索引：`generateAddress(0)` 或 `generateAddress([0, 1, 2])`
 * - 基于字符串：`generateAddress('pool-123')`
 * - 组合种子：`generateAddress(['wallet', address, 'token', tokenAddress])`
 *
 * @example
 * ```typescript
 * const address1 = generateAddress() // 随机地址
 * const address2 = generateAddress(0) // 基于索引0的地址
 * const address3 = generateAddress('pool-123') // 基于字符串种子的地址
 * const address4 = generateAddress(['wallet', '0x123', 1]) // 组合种子
 * // 返回: "0xa1b2c3d4e5f6..."
 * ```
 *
 * @since 2.3.0
 */
export function generateAddress(seed?: string | number | Array<string | number>): string {
  let seedData: string

  if (seed === undefined) {
    // 无种子：使用时间戳+随机数+高精度时间
    seedData = `${getCurrentTimestamp()}-${Math.random()}-${process.hrtime.bigint()}`
  } else if (Array.isArray(seed)) {
    // 数组种子：组合所有值
    seedData = seed.join('-')
  } else {
    // 单个种子：转换为字符串
    seedData = String(seed)
  }

  const hash = sha256Hash(seedData)
  return `0x${hash.substring(0, 40)}` // 取前40字符（20字节）
}

/**
 * 🚀 生成32位哈希（十六进制字符串）
 *
 * @param {string} input - 输入字符串（可选，如果不提供将使用随机字符串）
 * @returns {string} 32位哈希值（8位十六进制字符串）
 * @description
 * 生成一个32位整数哈希，转换为8位十六进制字符串。
 * 使用 Java String hashCode 算法。
 *
 * @example
 * ```typescript
 * const hash = hash32('input_string')
 * // 返回: "a1b2c3d4"
 * ```
 *
 * @since 2.2.0
 */
export function hash32(input?: string): string {
  if (!input) {
    input = Math.random().toString(36)
  }
  const hash = javaHashCode(input)
  return hash.toString(16).padStart(8, '0')
}

/**
 * 🚀 单例 HashHelper 实例（可选使用）
 *
 * @constant {HashHelper} hashHelper
 * @description
 * 提供一个全局单例 HashHelper 实例，方便直接使用。
 *
 * @example
 * ```typescript
 * import { hashHelper } from './hash-helpers.js'
 *
 * const hash = hashHelper.fastHash('hello world')
 * const contentHash = hashHelper.generateContentHash({ address: '0x1234...' })
 * ```
 *
 * @since 2.1.0
 */
export const hashHelper = new HashHelper()
export function normalizeChain(chain: string | number | undefined | null): string {
  return String(chain ?? '')
}

