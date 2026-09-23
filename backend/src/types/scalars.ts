/**
 * GraphQL Scalars - Backend type definitions
 *
 * Matches packages/uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks.ts
 * All built-in and custom scalars, mapped to their actual values.
 *
 * 后端 `process.env` 布尔解析不属于本文件；见 `backend/src/services/config/parseServiceEnvBool.ts`。
 */

/**
 * 共享的 GraphQL 类型 → TypeScript 类型映射
 * 供 generateDataSourceInterfaces 等脚本使用，避免重复定义。
 * 包含：内置标量 + 常见 GraphQL Schema 枚举/标量
 */
export const GRAPHQL_SCALAR_TO_TS: Record<string, string> = {
  // 内置标量 (matches Scalars type)
  ID: 'string',
  String: 'string',
  Boolean: 'boolean',
  Int: 'number',
  Float: 'number',
  AWSJSON: 'any',
  // 自定义/扩展标量
  BigDecimal: 'string',
  // 常见 GraphQL 枚举 (映射为 string)
  Chain: 'string',
  Currency: 'string',
  TokenStandard: 'string',
  ActivityType: 'string',
  SafetyLevel: 'string',
  NftStandard: 'string',
  OrderStatus: 'string',
  OrderType: 'string',
  TransactionType: 'string',
  ProtocolVersion: 'string',
  PoolTransactionType: 'string',
  NftActivityType: 'string',
  NftMarketplace: 'string',
  NftRarityProvider: 'string',
  ProtectionResult: 'string',
  ProtectionAttackType: 'string',
}

export type Scalars = {
  ID: string
  String: string
  Boolean: boolean
  Int: number
  Float: number
  /**
   * The `AWSJSON` scalar type provided by AWS AppSync, represents a JSON string that
   * complies with [RFC 8259](https://tools.ietf.org/html/rfc8259).
   * Supported forms: null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
   */
  AWSJSON: any
}

/**
 * RFC 8259 compliant JSON value - all supported forms.
 * @see https://tools.ietf.org/html/rfc8259
 */
export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }

/**
 * Type guard: check if value is a valid RFC 8259 JSON value.
 */
export function isJsonValue(value: unknown): value is JsonValue {
  if (value === null) {return true}
  if (typeof value === 'boolean' || typeof value === 'number' || typeof value === 'string') {return true}
  if (Array.isArray(value)) {return value.every(isJsonValue)}
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).every(isJsonValue)
  }
  return false
}

/**
 * Parse JSON string with runtime validation (RFC 8259).
 * @returns JsonValue if valid, null on parse error or invalid structure.
 */
export function parseSafe(input: string): JsonValue | null {
  try {
    const parsed = JSON.parse(input)
    return isJsonValue(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Human-readable reason when {@link parseSafe} would return null (for logs / diagnostics).
 */
export function diagnoseJsonParseFailure(input: string): string {
  try {
    const parsed = JSON.parse(input)
    if (!isJsonValue(parsed)) {
      return 'not_rfc8259_json_value'
    }
    return 'ok'
  } catch (error) {
    return error instanceof Error ? error.message : String(error)
  }
}
