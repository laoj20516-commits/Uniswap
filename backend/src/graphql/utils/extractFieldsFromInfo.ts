/**
 * 从 GraphQLResolveInfo 中提取查询字段的工具函数
 *
 * 这个工具函数允许在 resolver 中使用 `info` 参数来动态获取查询的字段信息，
 * 用于优化查询、验证数据源、或实现字段级别的权限控制。
 */

import { GraphQLResolveInfo, FieldNode, SelectionNode, ValueNode, ArgumentNode } from 'graphql'
import { GraphQLTypename } from '../../types/graphql.js'
import type { QueryArgsByField, SupportedQueryField } from './CacheKeyBuilder.js'
import { SUPPORTED_QUERY_FIELD_KEYS } from './CacheKeyBuilder.js'
import type { Token, TokenProject } from '../../types/graphql.js'
import type { ErrorContext } from './validation.js'

/** 与 resolveFieldCache 及 graphql.queries 对应的字段名（从 CacheKeyBuilder / graphql.queries 派生，非硬编码） */
export type ResolvedFieldName =
  | SupportedQueryField
  | Exclude<keyof Token, '__typename'>
  | Exclude<keyof TokenProject, '__typename'>

/** 与 graphql.queries 中 *Args 对应的字段参数联合类型（从 QueryArgsByField 派生） */
export type ResolvedFieldArgs =
  | QueryArgsByField[SupportedQueryField]
  | Record<string, unknown>
  | null
/**
 * 从 GraphQLResolveInfo 中提取请求的字段路径
 */
export interface FieldPath {
  path: string[]
  alias?: string
  argumentsObj?: Record<string, unknown>
  errorContext?: ErrorContext
}

/**
 * 从 GraphQLResolveInfo 中提取所有请求的字段路径
 *
 * @param info GraphQLResolveInfo 对象
 * @param parentPath 父路径（用于递归）
 * @returns 字段路径数组
 */
export function extractFieldsFromInfo(
  info: GraphQLResolveInfo,
  parentPath: string[] = []
): FieldPath[] {
  const fields: FieldPath[] = []
  const fieldNode = info.fieldNodes?.[0]

  if (!fieldNode) {
    return fields
  }

  if (parentPath.length === 0) {
    const currentFieldName = fieldNode.name?.value
    if (currentFieldName) {
      const argumentsObj: Record<string, unknown> = {}
      if (fieldNode.arguments && fieldNode.arguments.length > 0) {
        for (const arg of fieldNode.arguments as readonly ArgumentNode[]) {
          argumentsObj[arg.name.value] = extractArgumentValue(arg.value, info.variableValues ?? {})
        }
      }
      fields.push({
        path: [currentFieldName],
        alias: fieldNode.alias?.value,
        argumentsObj: Object.keys(argumentsObj).length > 0 ? argumentsObj : undefined,
      })
    }
  }

  if (!fieldNode.selectionSet || !fieldNode.selectionSet.selections) {
    return fields
  }

  extractFieldsFromSelectionSet(
    fieldNode.selectionSet.selections as readonly SelectionNode[],
    parentPath,
    info,
    fields
  )

  return fields
}

/**
 * 从选择集中提取字段
 */
function extractFieldsFromSelectionSet(
  selections: readonly SelectionNode[],
  parentPath: string[],
  info: GraphQLResolveInfo,
  fields: FieldPath[]
): void {
  for (const selection of selections) {
    if (selection.kind === 'Field') {
      const fieldNode = selection as FieldNode
      const fieldName = fieldNode.name.value
      const alias = fieldNode.alias?.value
      const fieldPath = [...parentPath, alias || fieldName]

      // 提取字段参数
      const argumentsObj: Record<string, unknown> = {}
      if (fieldNode.arguments && fieldNode.arguments.length > 0) {
        for (const arg of fieldNode.arguments as readonly ArgumentNode[]) {
          argumentsObj[arg.name.value] = extractArgumentValue(arg.value, info.variableValues)
        }
      }

      fields.push({
        path: fieldPath,
        alias: alias || undefined,
        argumentsObj: Object.keys(argumentsObj).length > 0 ? argumentsObj : undefined,
      })

      // 递归处理嵌套字段
      if (fieldNode.selectionSet) {
        extractFieldsFromSelectionSet(
          fieldNode.selectionSet.selections as readonly SelectionNode[],
          fieldPath,
          info,
          fields
        )
      }
    } else if (selection.kind === 'FragmentSpread') {
      // 处理 Fragment Spread
      const fragmentName = selection.name.value
      const fragment = info.fragments?.[fragmentName]

      if (fragment && fragment.selectionSet && fragment.selectionSet.selections) {
        extractFieldsFromSelectionSet(
          fragment.selectionSet.selections as readonly SelectionNode[],
          parentPath,
          info,
          fields
        )
      }
    } else if (selection.kind === 'InlineFragment') {
      // 处理内联 Fragment
      if (selection.selectionSet && selection.selectionSet.selections) {
        extractFieldsFromSelectionSet(
          selection.selectionSet.selections as readonly SelectionNode[],
          parentPath,
          info,
          fields
        )
      }
    }
  }
}

/**
 * 提取参数值（处理变量引用）
 */
function extractArgumentValue(value: ValueNode, variableValues: Record<string, unknown>): unknown {
  if (value.kind === 'Variable') {
    return variableValues?.[value.name.value]
  } else if (value.kind === 'IntValue') {
    return parseInt(value.value, 10)
  } else if (value.kind === 'FloatValue') {
    return parseFloat(value.value)
  } else if (value.kind === 'StringValue') {
    return value.value
  } else if (value.kind === 'BooleanValue') {
    return value.value
  } else if (value.kind === 'NullValue') {
    return null
  } else if (value.kind === 'ListValue') {
    return value.values.map((v: ValueNode) => extractArgumentValue(v, variableValues))
  } else if (value.kind === 'ObjectValue') {
    const obj: Record<string, unknown> = {}
    for (const field of value.fields ?? []) {
      if ('name' in field && 'value' in field && field.name && field.value) {
        obj[(field.name as { value: string }).value] = extractArgumentValue(
          field.value as ValueNode,
          variableValues
        )
      }
    }
    return obj
  } else if (value.kind === 'EnumValue') {
    return (value as { value: string }).value
  }
  return value
}

/**
 * 检查是否请求了特定字段
 *
 * @param info GraphQLResolveInfo 对象
 * @param fieldPath 要检查的字段路径（如 ['market', 'price']）
 * @returns 是否请求了该字段
 */
export function hasRequestedField(
  info: GraphQLResolveInfo,
  fieldPath: string[]
): boolean {
  const fields = extractFieldsFromInfo(info)
  return fields.some(field => {
    if (field.path.length !== fieldPath.length) {
      return false
    }
    return field.path.every((segment, index) => segment === fieldPath[index])
  })
}

/**
 * 检查是否请求了任何指定的字段
 *
 * @param info GraphQLResolveInfo 对象
 * @param fieldPaths 要检查的字段路径数组
 * @returns 是否请求了任何字段
 */
export function hasAnyRequestedField(
  info: GraphQLResolveInfo,
  fieldPaths: string[][]
): boolean {
  return fieldPaths.some(path => hasRequestedField(info, path))
}

/**
 * 获取请求的字段名称列表（扁平化）
 *
 * @param info GraphQLResolveInfo 对象
 * @returns 字段名称数组
 */
export function getRequestedFieldNames(info: GraphQLResolveInfo): string[] {
  const fields = extractFieldsFromInfo(info)
  return fields.map(field => field.path.join('.') as string)
}

/**
 * 从 GraphQLResolveInfo 中提取指定字段的参数
 *
 * @param info GraphQLResolveInfo 对象
 * @param fieldName 字段名称（如 'topV2Pairs'）
 * @returns 字段参数对象，如果字段不存在则返回 null
 *
 * @example
 * ```typescript
 * const args = extractFieldArguments(info, 'topV2Pairs')
 * // 返回: { chain: 'ETHEREUM', first: 10, tvlCursor: 1000000, tokenFilter: '0x...' }
 * ```
 */
export function extractFieldArguments(
  info: GraphQLResolveInfo,
  fieldName: string
): Record<string, unknown> | null {
  const fields = extractFieldsFromInfo(info)
  const field = fields.find(f => f.path[0] === fieldName || f.path[f.path.length - 1] === fieldName)

  if (!field) {
    return null
  }
  // 有参数时返回参数对象；无参数时返回 {}，便于 resolveFieldCache 用默认值构建缓存键并与 resolver 的 getCached/setCached 一致
  return field.argumentsObj ?? {}
}

/**
 * 是否应将 Token 写入缓存（用于 unifiedDataSourceStructure 等路径，避免 prefetch 已命中后的冗余 overwrite）。
 * 当 Token 已存在缓存中时跳过写入，防止同请求内 HIT 后又 SET 同 key。
 */
export function shouldWriteTokenToCache(
  cacheDataSource: { hasCached: (key: string) => boolean },
  tokenCacheKey: string
): boolean {
  return !cacheDataSource.hasCached(tokenCacheKey)
}

/**
 * 当前解析字段的上下文（与 schema / graphql.queries 对应，供缓存键与 cacheDataSource 精准对接）。
 * 用于 resolveFieldCache：根据 parentType + fieldName + fieldArgs 自动生成 CacheKeys 并读缓存。
 * fieldName、fieldArgs 与 server/src/types/graphql.queries 及 graphql.inputs 中的类型一致。
 */
export function getResolveFieldContext(info: GraphQLResolveInfo): {
  parentTypeName: GraphQLTypename
  fieldName: ResolvedFieldName | string
  fieldArgs: ResolvedFieldArgs
} {
  const parentTypeName = (info.parentType?.name ?? '') as GraphQLTypename
  const fieldName = (info.fieldName ?? '') as ResolvedFieldName | string
  const fieldArgs = (fieldName ? extractFieldArguments(info, fieldName) : null) as ResolvedFieldArgs
  return { parentTypeName, fieldName, fieldArgs }
}

/**
 * 判断当前 Query 字段是否应执行「提前返回空结果」短路逻辑。
 *
 * 原 bug：resolver 中使用 `fields.some(f => f.path.includes(fieldName))` 判断时，
 * extractFieldsFromInfo 返回的 path 来自当前字段的 selectionSet 子字段（如 edges、node），
 * 不包含根字段名，导致该条件对 Query 层永远为 false，本意「防循环」的逻辑无效。
 *
 * 本函数利用 CacheKeyBuilder.SUPPORTED_QUERY_FIELD_KEYS 做统一判断：
 * - 对已注册的 Query 字段：恒返回 false（不短路，执行正常解析）
 * - 未注册或非 Query 字段：返回 false（保守起见不短路）
 *
 * Resolver 可调用：if (shouldShortCircuitQueryField(info)) return empty
 * 由于恒为 false，相当于移除错误的提前返回，数据可正常获取。
 *
 * @param info GraphQLResolveInfo
 * @returns true=应短路返回空，false=继续正常解析。对 SUPPORTED_QUERY_FIELD_KEYS 中字段恒为 false
 */
export function shouldShortCircuitQueryField(info: GraphQLResolveInfo): boolean {
  if (info.parentType?.name !== 'Query') {return false}
  const fieldName = info.fieldName
  if (!fieldName) {return false}
  if (!(SUPPORTED_QUERY_FIELD_KEYS as readonly string[]).includes(fieldName)) {return false}
  // 对已注册 Query 字段，原 path.includes 逻辑有误，不应短路
  return false
}
