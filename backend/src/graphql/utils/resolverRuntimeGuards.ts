/**
 * Resolver 运行时辅助：在 strict 模式下对返回值做轻量契约提示（不替代 GraphQL 非空类型检查）
 *
 * - GRAPHQL_STRICT_RESOLVER_ASSERTS=true 时在非 production 对「声明为非空却返回 null/undefined」打 warn。
 * - 供新 resolver 或重构时按需调用；不要求全库一次性改完。
 */
import { getLogger } from '../../utils/logger.js'

function strictAssertsEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {return false}
  return process.env.GRAPHQL_STRICT_RESOLVER_ASSERTS === 'true'
}

/**
 * @param allowNull 对应 GraphQL 字段是否可为 null
 */
export function assertResolverField<T>(
  resolverPath: string,
  value: T | null | undefined,
  allowNull: boolean
): T | null | undefined {
  if (!strictAssertsEnabled()) {return value}
  if (!allowNull && (value === undefined || value === null)) {
    getLogger().warn('GraphQL resolver: unexpected null/undefined for non-null field', { resolverPath })
  }
  return value
}
