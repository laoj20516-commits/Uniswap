/**
 * 数据源结构验证脚本
 *
 * 基于 packages/uniswap/src/data/graphql 目录下的实际 GraphQL 查询
 * 验证本地数据源结构是否包含所有必需的字段
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { parse, visit, print, SelectionSetNode } from 'graphql'
import type { LocalTokenDataSource, LocalPoolDataSource, LocalPortfolioDataSource } from '../types/dataSource.types.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

// 路径配置
const FRONTEND_GRAPHQL_DIR = path.resolve(__dirname, '../../../packages/uniswap/src/data/graphql/uniswap-data-api')
const FRONTEND_SCHEMA_FILE = path.join(FRONTEND_GRAPHQL_DIR, 'schema.graphql')
const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const UNIFIED_DATA_SOURCE_PATH = path.join(WEB_DATA_DIR, 'unifiedDataSource.json')
const LOCAL_TOKENS_PATH = path.join(WEB_DATA_DIR, 'localTokens.json')
const LOCAL_POOLS_PATH = path.join(WEB_DATA_DIR, 'localPools.json')
const LOCAL_PORTFOLIOS_PATH = path.join(WEB_DATA_DIR, 'localPortfolios.json')

/**
 * Schema 字段信息映射
 * 格式: typeName.fieldName -> { isRequired: boolean, type: string }
 */
interface SchemaFieldInfo {
  isRequired: boolean
  type: string
}

type SchemaFieldMap = Map<string, SchemaFieldInfo>

// Fragment 定义存储
interface FragmentDefinition {
  name: string
  typeCondition: string
  selectionSet: SelectionSetNode
}

/**
 * 从 GraphQL 查询中提取字段路径
 */
interface FieldPath {
  path: string[]
  alias?: string
  argumentsObj?: Record<string, any>
  type: string
  isRequired: boolean
}

/**
 * 简化的字段提取（不依赖完整的 GraphQL AST 解析）
 */
function extractFieldsSimple(content: string): string[] {
  const fields: string[] = []

  // 提取 fragment 定义
  const fragmentRegex = /fragment\s+(\w+)\s+on\s+\w+\s*\{([^}]+)\}/gs
  let match
  while ((match = fragmentRegex.exec(content)) !== null) {
    const fragmentContent = match[2]
    // 提取字段名（简单匹配）
    const fieldRegex = /(\w+)(?:\s*\{|\s*$)/g
    let fieldMatch
    while ((fieldMatch = fieldRegex.exec(fragmentContent)) !== null) {
      fields.push(fieldMatch[1])
    }
  }

  // 提取查询字段
  const queryRegex = /(?:query|mutation)\s+\w+\s*[^{]*\{([^}]+)\}/gs
  while ((match = queryRegex.exec(content)) !== null) {
    const queryContent = match[1]
    const fieldRegex = /(\w+)(?:\s*\{|\s*\(|\s*:|\s*$)/g
    let fieldMatch
    while ((fieldMatch = fieldRegex.exec(queryContent)) !== null) {
      if (!['query', 'mutation', 'subscription', 'fragment'].includes(fieldMatch[1])) {
        fields.push(fieldMatch[1])
      }
    }
  }

  return Array.from(new Set(fields))
}

/**
 * 解析 GraphQL 查询/片段，提取所有字段
 * @param selectionSet GraphQL 选择集
 * @param parentPath 父路径
 * @param fragments Fragment 定义映射
 * @param visitedFragments 已访问的 Fragment 集合（防止循环引用）
 * @param schemaMap Schema 字段映射（用于获取字段必需性信息）
 * @param parentTypeName 父类型名称（用于从 Schema 中查找字段信息）
 */
function extractFieldsFromSelectionSet(
  selectionSet: any,
  parentPath: string[] = [],
  fragments: Map<string, FragmentDefinition> = new Map(),
  visitedFragments: Set<string> = new Set(),
  schemaMap: SchemaFieldMap = new Map(),
  parentTypeName: string = 'Token'
): FieldPath[] {
  const fields: FieldPath[] = []

  if (!selectionSet || !selectionSet.selections) {
    return fields
  }

  for (const selection of selectionSet.selections) {
    if (selection.kind === 'Field') {
      // 处理字段别名（如 volume24H: volume(...)）
      const fieldName = selection.alias?.value || selection.name.value
      const actualFieldName = selection.name.value // 实际字段名（用于 Schema 查找）
      const fieldPath = [...parentPath, fieldName]

      // 从 Schema 中获取字段的必需性信息
      const isRequired = getFieldRequiredFromSchema(parentTypeName, actualFieldName, schemaMap)

      // 推断字段类型
      const fieldType = inferTypeFromPath(fieldPath, schemaMap, parentTypeName, actualFieldName)

      fields.push({
        path: fieldPath,
        type: fieldType,
        isRequired,
      })

      // 推断嵌套字段的类型名称
      // 如果字段是对象类型，需要推断其类型名称以便递归查找
      const nestedTypeName = inferNestedTypeName(parentTypeName, actualFieldName, schemaMap)

      // 递归处理嵌套字段
      if (selection.selectionSet) {
        const nestedFields = extractFieldsFromSelectionSet(
          selection.selectionSet,
          fieldPath,
          fragments,
          visitedFragments,
          schemaMap,
          nestedTypeName
        )
        fields.push(...nestedFields)
      }
    } else if (selection.kind === 'FragmentSpread') {
      const fragmentName = selection.name.value

      // 防止循环引用
      if (visitedFragments.has(fragmentName)) {
        continue
      }

      const fragment = fragments.get(fragmentName)
      if (fragment && fragment.selectionSet) {
        // 使用 Fragment 的类型条件作为父类型
        const fragmentTypeName = fragment.typeCondition
        visitedFragments.add(fragmentName)
        const fragmentFields = extractFieldsFromSelectionSet(
          fragment.selectionSet,
          parentPath,
          fragments,
          visitedFragments,
          schemaMap,
          fragmentTypeName
        )
        fields.push(...fragmentFields)
        visitedFragments.delete(fragmentName)
      }
    } else if (selection.kind === 'InlineFragment') {
      // 内联 Fragment 可能有类型条件
      const typeCondition = selection.typeCondition?.name?.value || parentTypeName
      if (selection.selectionSet) {
        const inlineFields = extractFieldsFromSelectionSet(
          selection.selectionSet,
          parentPath,
          fragments,
          visitedFragments,
          schemaMap,
          typeCondition
        )
        fields.push(...inlineFields)
      }
    }
  }

  return fields
}

/**
 * 推断嵌套字段的类型名称
 * 根据父类型和字段名，从 Schema 中查找字段的类型
 */
function inferNestedTypeName(
  parentTypeName: string,
  fieldName: string,
  schemaMap: SchemaFieldMap
): string {
  const key = `${parentTypeName}.${fieldName}`
  const fieldInfo = schemaMap.get(key)

  if (fieldInfo) {
    // 从类型字符串中提取类型名称（去除 ! 和 []）
    const typeString = fieldInfo.type
    // 移除 ! 和 [] 标记，提取基础类型名
    const baseType = typeString.replace(/[!\[\]]/g, '')
    return baseType
  }

  // 如果未找到，使用默认推断
  return inferTypeNameFromPath([fieldName])
}

/**
 * 从 Schema 中获取字段类型
 * @param typeName GraphQL 类型名称（如 'Portfolio', 'TokenBalance'）
 * @param fieldName 字段名称（如 'ownerAddress', 'tokenBalances'）
 * @param schemaMap Schema 字段映射
 * @returns 字段类型字符串，如果未找到则返回 null
 */
function getFieldTypeFromSchema(
  typeName: string,
  fieldName: string,
  schemaMap: SchemaFieldMap
): string | null {
  const key = `${typeName}.${fieldName}`
  const fieldInfo = schemaMap.get(key)

  if (fieldInfo) {
    return fieldInfo.type
  }

  return null
}

/**
 * 根据字段名推断类型（当无法从 schema 获取时使用）
 */
function inferTypeFromFieldName(fieldName: string): string {
  // 常见的字段类型推断规则
  if (fieldName === 'id') return 'ID'
  if (fieldName === 'ownerAddress' || fieldName === 'address') return 'String'
  if (fieldName === 'tokenBalances') return '[TokenBalance]'
  if (fieldName === 'quantity') return 'String'
  if (fieldName === 'isHidden') return 'Boolean'
  if (fieldName === 'chain' || fieldName === 'chainId') return 'Chain'
  if (fieldName === 'decimals') return 'Int'
  if (fieldName === 'symbol' || fieldName === 'name') return 'String'

  return 'Unknown'
}


/**
 * 解析 GraphQL Schema，提取字段的必需性信息
 * 从前端 schema.graphql 文件中提取每个类型的字段定义，包括是否必需（! 标记）
 */
function parseSchemaFields(): SchemaFieldMap {
  const schemaMap: SchemaFieldMap = new Map()

  // 读取前端的 GraphQL schema 文件
  if (!fs.existsSync(FRONTEND_SCHEMA_FILE)) {
    console.warn(`Warning: Frontend schema file not found at ${FRONTEND_SCHEMA_FILE}, falling back to field name inference`)
    return schemaMap
  }

  try {
    const schemaContent = fs.readFileSync(FRONTEND_SCHEMA_FILE, 'utf-8')
    const schemaDocument = parse(schemaContent)

    // 遍历 schema 文档
    visit(schemaDocument, {
      ObjectTypeDefinition(node) {
        const typeName = node.name.value

        if (node.fields) {
          for (const field of node.fields) {
            const fieldName = field.name.value
            const key = `${typeName}.${fieldName}`

            // 检查字段类型是否必需
            // 必需字段的类型定义包含 ! 标记
            const isRequired = isTypeRequired(field.type)
            const typeString = getTypeString(field.type)

            schemaMap.set(key, {
              isRequired,
              type: typeString,
            })
          }
        }
      },
      InterfaceTypeDefinition(node) {
        const typeName = node.name.value

        if (node.fields) {
          for (const field of node.fields) {
            const fieldName = field.name.value
            const key = `${typeName}.${fieldName}`

            const isRequired = isTypeRequired(field.type)
            const typeString = getTypeString(field.type)

            schemaMap.set(key, {
              isRequired,
              type: typeString,
            })
          }
        }
      },
    })
  } catch (error) {
    console.error(`Error parsing schema: ${error}`)
    if (error instanceof Error && error.stack) {
      console.error('Stack trace:', error.stack)
    }
  }

  return schemaMap
}

/**
 * 检查 GraphQL 类型是否为必需（包含 ! 标记）
 */
function isTypeRequired(typeNode: any): boolean {
  if (!typeNode) return false

  // NamedType 不是必需的
  if (typeNode.kind === 'NamedType') {
    return false
  }

  // NonNullType 是必需的
  if (typeNode.kind === 'NonNullType') {
    return true
  }

  // ListType 需要检查内部类型
  if (typeNode.kind === 'ListType') {
    return isTypeRequired(typeNode.type)
  }

  return false
}

/**
 * 获取 GraphQL 类型的字符串表示
 */
function getTypeString(typeNode: any): string {
  if (!typeNode) return 'Unknown'

  if (typeNode.kind === 'NamedType') {
    return typeNode.name.value
  }

  if (typeNode.kind === 'NonNullType') {
    return `${getTypeString(typeNode.type)}!`
  }

  if (typeNode.kind === 'ListType') {
    const innerType = getTypeString(typeNode.type)
    return `[${innerType}]`
  }

  return 'Unknown'
}

/**
 * 从 Schema 中获取字段的必需性信息
 * @param typeName GraphQL 类型名称（如 'Token', 'TokenProject'）
 * @param fieldName 字段名称（如 'id', 'chain', 'symbol'）
 * @param schemaMap Schema 字段映射
 * @returns 字段是否必需，如果未找到则返回 false
 */
function getFieldRequiredFromSchema(
  typeName: string,
  fieldName: string,
  schemaMap: SchemaFieldMap
): boolean {
  const key = `${typeName}.${fieldName}`
  const fieldInfo = schemaMap.get(key)

  if (fieldInfo) {
    return fieldInfo.isRequired
  }

  // 如果未找到，尝试查找父类型（如 TokenProject 的字段可能在 Token 中）
  // 这里可以根据实际需要扩展查找逻辑

  return false
}

/**
 * 从字段路径推断 GraphQL 类型名称
 * 根据字段路径的第一个元素推断类型（如 ['id', 'chain'] -> 'Token'）
 */
function inferTypeNameFromPath(fieldPath: string[]): string {
  if (fieldPath.length === 0) return 'Unknown'

  // 根据第一个字段推断类型
  // 这需要根据实际的查询结构来调整
  const firstField = fieldPath[0]

  // 常见的类型推断规则
  if (firstField === 'token' || firstField === 'token0' || firstField === 'token1') {
    return 'Token'
  }

  if (firstField === 'project') {
    return 'TokenProject'
  }

  if (firstField === 'market') {
    return 'TokenMarket'
  }

  if (firstField === 'v2Pair' || firstField === 'v3Pool' || firstField === 'v4Pool') {
    return firstField === 'v2Pair' ? 'V2Pair' : firstField === 'v3Pool' ? 'V3Pool' : 'V4Pool'
  }

  // 默认推断为 Token（因为大多数查询都是 Token 相关的）
  return 'Token'
}

/**
 * 根据查询名称推断返回类型
 * GraphQL 查询通常返回 Query 类型，但我们需要找到查询字段的实际返回类型
 */
function inferQueryReturnType(queryName: string): string {
  // 根据查询名称推断类型
  // 这里可以根据实际的查询结构来调整
  if (queryName.toLowerCase().includes('token')) {
    return 'Token'
  }
  if (queryName.toLowerCase().includes('pool') || queryName.toLowerCase().includes('pair')) {
    return 'V3Pool' // 默认返回 V3Pool，但实际需要根据查询字段确定
  }
  if (queryName.toLowerCase().includes('portfolio')) {
    return 'Portfolio'
  }

  // 默认返回 'Token'，因为大多数查询都是 Token 相关的
  return 'Token'
}

/**
 * 从类型路径推断 GraphQL 类型
 * @param path 字段路径
 * @param schemaMap Schema 字段映射（可选）
 * @param parentTypeName 父类型名称（可选）
 * @param fieldName 字段名称（可选）
 */
function inferTypeFromPath(
  path: string[],
  schemaMap?: SchemaFieldMap,
  parentTypeName?: string,
  fieldName?: string
): string {
  // 如果提供了 Schema 信息，优先使用
  if (schemaMap && parentTypeName && fieldName) {
    const key = `${parentTypeName}.${fieldName}`
    const fieldInfo = schemaMap.get(key)
    if (fieldInfo) {
      return fieldInfo.type
    }
  }

  const lastField = path[path.length - 1]

  // 根据字段名推断类型（回退方案）
  if (lastField === 'id') return 'ID'
  if (lastField === 'value') return 'Float'
  if (lastField === 'currency') return 'Currency'
  if (lastField === 'timestamp') return 'Int'
  if (lastField === 'chain') return 'Chain'
  if (lastField === 'address') return 'String'
  if (lastField === 'symbol' || lastField === 'name') return 'String'
  if (lastField === 'decimals') return 'Int'
  if (lastField === 'standard') return 'TokenStandard'

  return 'Unknown'
}

/**
 * 加载并解析所有 Fragment 定义
 */
function loadFragments(): Map<string, FragmentDefinition> {
  const fragments = new Map<string, FragmentDefinition>()
  const queriesFile = path.join(FRONTEND_GRAPHQL_DIR, 'queries.graphql')

  if (!fs.existsSync(queriesFile)) {
    console.warn(`Warning: queries.graphql not found at ${queriesFile}`)
    return fragments
  }

  try {
    const content = fs.readFileSync(queriesFile, 'utf-8')
    const document = parse(content)

    visit(document, {
      FragmentDefinition(node) {
        fragments.set(node.name.value, {
          name: node.name.value,
          typeCondition: node.typeCondition.name.value,
          selectionSet: node.selectionSet,
        })
      },
    })
  } catch (error) {
    console.error(`Error parsing fragments: ${error}`)
  }

  return fragments
}

/**
 * 解析 GraphQL 查询文件（简化版本）
 * @param filePath GraphQL 文件路径
 * @param schemaMap Schema 字段映射
 * @param verbose 是否显示详细信息
 */
function parseGraphQLFile(
  filePath: string,
  schemaMap: SchemaFieldMap,
  verbose: boolean = false
): {
  queries: Array<{ name: string; fields: FieldPath[] }>
  fragments: Array<{ name: string; fields: FieldPath[] }>
} {
  const content = fs.readFileSync(filePath, 'utf-8')

  const queries: Array<{ name: string; fields: FieldPath[] }> = []
  const fragments: Array<{ name: string; fields: FieldPath[] }> = []

  try {
    const document = parse(content)
    const allFragments = loadFragments()

    // 首先收集文件中的所有 fragment 定义
    const fileFragments = new Map<string, FragmentDefinition>()
    visit(document, {
      FragmentDefinition(node) {
        fileFragments.set(node.name.value, {
          name: node.name.value,
          typeCondition: node.typeCondition.name.value,
          selectionSet: node.selectionSet,
        })
      },
    })

    // 合并全局和文件内的 fragments
    const mergedFragments = new Map([...allFragments, ...fileFragments])

    visit(document, {
      OperationDefinition(node) {
        if (node.operation === 'query' && node.selectionSet) {
          const queryName = node.name?.value || 'Anonymous'
          // 推断查询的返回类型（通常是 Query 类型）
          // 这里需要根据实际的查询结构来推断，暂时使用 'Token' 作为默认值
          const returnTypeName = inferQueryReturnType(queryName)
          const fields = extractFieldsFromSelectionSet(
            node.selectionSet,
            [],
            mergedFragments,
            new Set(),
            schemaMap,
            returnTypeName
          )
          queries.push({ name: queryName, fields })

          // 在 verbose 模式下，显示查询信息
          if (verbose && fields.length > 0) {
            console.log(`    Query: ${queryName} (${fields.length} fields)`)
            // 使用 print 显示查询的简化版本（仅显示前几行）
            try {
              const queryPreview = print(node)
              const previewLines = queryPreview.split('\n').slice(0, 5).join('\n')
              if (previewLines.length < 300) {
                console.log(`    Preview:\n${previewLines}...`)
              }
            } catch (e) {
              // 如果 print 失败，忽略（不影响主流程）
            }
          }
        }
      },
      FragmentDefinition(node) {
        if (node.selectionSet) {
          const typeCondition = node.typeCondition.name.value
          const fields = extractFieldsFromSelectionSet(
            node.selectionSet,
            [],
            mergedFragments,
            new Set(),
            schemaMap,
            typeCondition
          )
          fragments.push({ name: node.name.value, fields })
        }
      },
    })
  } catch (error) {
    // 如果解析失败，使用简化方法
    const errorMessage = error instanceof Error ? error.message : String(error)
    console.warn(`Error parsing GraphQL file ${filePath}: ${errorMessage}`)
    if (verbose && error instanceof Error && error.stack) {
      console.warn('Stack trace:', error.stack)
    }
    console.warn(
      `Warning: Failed to parse ${path.relative(process.cwd(), filePath)} with GraphQL parser: ${error instanceof Error ? error.message : String(error)}`
    )
    const simpleFields = extractFieldsSimple(content)
    queries.push({
      name: 'ParsedQuery',
      fields: simpleFields.map(field => ({
        path: [field],
        type: 'Unknown',
        isRequired: false,
      })),
    })
  }

  return { queries, fragments }
}

/**
 * 检查数据对象是否包含字段路径
 * 支持数组字段（如 project.tokens[].id）
 * 支持字段别名（如 logoURI 可以满足 logo.url）
 */
function hasFieldPath(data: any, fieldPath: string[]): boolean {
  let current = data
  for (let i = 0; i < fieldPath.length; i++) {
    const segment = fieldPath[i]

    // 如果是最后一个字段，检查字段是否存在（即使值为 null，字段也存在）
    const isLastSegment = i === fieldPath.length - 1

    if (current === null || current === undefined) {
      // 如果已经到达最后一个字段，且当前值是 null/undefined，检查字段是否在父对象中
      if (isLastSegment && i > 0) {
        // 回溯到父对象检查字段是否存在
        let parent = data
        for (let j = 0; j < i; j++) {
          if (parent === null || parent === undefined || typeof parent !== 'object') {
            return false
          }
          parent = parent[fieldPath[j]]
        }
        // 检查父对象中是否有该字段（即使值为 null）
        return segment in parent
      }
      return false
    }

    // 如果是数组，检查数组元素
    if (Array.isArray(current)) {
      // 对于数组，检查第一个元素是否包含后续路径
      if (current.length === 0) {
        return false // 空数组不包含任何字段
      }
      // 递归检查数组中的第一个元素
      return hasFieldPath(current[0], fieldPath.slice(i))
    }

    if (typeof current !== 'object') {
      return false
    }

    // 检查字段是否存在
    if (segment in current) {
      current = current[segment]
      // 如果这是最后一个字段，且值为 null，字段仍然存在（可选字段可以为 null）
      if (isLastSegment && (current === null || current === undefined)) {
        return true // 字段存在，只是值为 null
      }
      continue
    }

    // 特殊处理：logo 字段
    // 如果查找 logo.id 或 logo.url，但数据中有 logoURI，也算存在
    if (segment === 'logo' && i < fieldPath.length - 1) {
      const nextSegment = fieldPath[i + 1]
      if (nextSegment === 'url' && 'logoURI' in current) {
        return true // logoURI 可以满足 logo.url
      }
      if (nextSegment === 'id' && 'logoURI' in current) {
        return true // 有 logoURI 就认为有 logo.id
      }
      // 如果查找 logo 对象本身，检查是否有 logoURI 或 logo 对象
      if (i === fieldPath.length - 1 && 'logoURI' in current) {
        return true // 有 logoURI 就认为有 logo 对象
      }
    }

    // 如果字段不存在，返回 false
    if (!(segment in current)) {
      return false
    }

    current = current[segment]
  }
  return true
}

/**
 * 判断字段是否应该由 Resolver 生成，而不是在本地数据源中
 * 这些字段通常是通过 GraphQL resolver 动态计算的
 */
function isResolverGeneratedField(fieldPath: string[]): boolean {
  const pathStr = fieldPath.join('.')

  // 这些字段由 resolver 生成，不在本地数据源中
  const resolverFields = [
    'project.markets', // TokenProject.markets 是 resolver 方法
    'project.tokens', // TokenProject.tokens 是 resolver 方法（虽然本地可能有，但结构可能不同）
    'market.volume', // TokenMarket.volume 是 resolver 方法
    'market.pricePercentChange', // TokenMarket.pricePercentChange 是 resolver 方法
    'market.priceHistory', // TokenMarket.priceHistory 是 resolver 方法
    'market.historicalVolume', // TokenMarket.historicalVolume 是 resolver 方法
    'market.historicalTvl', // TokenMarket.historicalTvl 是 resolver 方法
    'market.ohlc', // TokenMarket.ohlc 是 resolver 方法
    'market.priceHighLow', // TokenMarket.priceHighLow 是 resolver 方法
    'v2Transactions', // Token.v2Transactions 是 resolver 方法
    'v3Transactions', // Token.v3Transactions 是 resolver 方法
    'v4Transactions', // Token.v4Transactions 是 resolver 方法
    'transactions', // Pool.transactions 是 resolver 方法
    'cumulativeVolume', // Pool.cumulativeVolume 是 resolver 方法
    'historicalVolume', // Pool.historicalVolume 是 resolver 方法
    'priceHistory', // Pool.priceHistory 是 resolver 方法
    'totalLiquidityPercentChange24h', // Pool.totalLiquidityPercentChange24h 由 resolver 动态计算
    'totalLiquidityPercentChange24h.value', // Pool.totalLiquidityPercentChange24h.value 由 resolver 动态计算
    'ticks', // Pool.ticks 由 resolver 从 subgraph 查询
    'ticks.liquidityNet', // V3PoolTick.liquidityNet 由 resolver 从 subgraph 查询
    'ticks.price0', // V3PoolTick.price0 由 resolver 从 subgraph 查询
    'ticks.price1', // V3PoolTick.price1 由 resolver 从 subgraph 查询
    'ticks.tick', // V3PoolTick.tick 由 resolver 从 subgraph 查询
  ]

  // 检查路径是否以任何 resolver 字段开头
  for (const resolverField of resolverFields) {
    if (pathStr.startsWith(resolverField)) {
      return true
    }
  }

  // 检查嵌套路径中的 markets（如 token0.project.markets）
  if (pathStr.includes('.markets') || pathStr.includes('.project.markets')) {
    return true
  }

  // Pool 数据源中的 token0/token1 的 project 和 market 字段由 resolver 生成
  // 因为 PoolToken 只包含基本字段，不包含完整的 project 和 market
  // token0.project 和 token1.project 由 TokenResolver.project 生成
  // token0.market 和 token1.market 由 TokenResolver.market 生成
  if (pathStr.startsWith('token0.project') || pathStr.startsWith('token1.project')) {
    return true
  }
  if (pathStr.startsWith('token0.market') || pathStr.startsWith('token1.market')) {
    return true
  }

  // transactions 中的 token0/token1 的 project 和 market 也由 resolver 生成
  if (pathStr.startsWith('transactions.token0.project') || pathStr.startsWith('transactions.token1.project')) {
    return true
  }
  if (pathStr.startsWith('transactions.token0.market') || pathStr.startsWith('transactions.token1.market')) {
    return true
  }

  // Portfolio 数据源中的 resolver 生成字段
  // tokensTotalDenominatedValue 由 resolver 计算（从 tokenBalances 汇总）
  if (pathStr.startsWith('tokensTotalDenominatedValue')) {
    return true
  }
  // tokensTotalDenominatedValueChange 由 resolver 计算
  if (pathStr.startsWith('tokensTotalDenominatedValueChange')) {
    return true
  }
  // tokenBalances 中的 token.project 和 token.market 由 resolver 生成
  if (pathStr.startsWith('tokenBalances.token.project') || pathStr.startsWith('tokenBalances.token.market')) {
    return true
  }
  // tokenBalances 中的 token.feeData 和 token.protectionInfo 由 resolver 生成
  // 这些字段在 TokenResolver 中动态生成，不在 Portfolio 数据源中
  if (pathStr.startsWith('tokenBalances.token.feeData') || pathStr.startsWith('tokenBalances.token.protectionInfo')) {
    return true
  }
  // tokenBalances 中的 tokenProjectMarket 由 resolver 生成
  if (pathStr.startsWith('tokenBalances.tokenProjectMarket')) {
    return true
  }
  // nftBalances 和 assetActivities 不是 Portfolio 数据源的核心字段，由 resolver 生成或来自其他数据源
  if (pathStr.startsWith('nftBalances.') || pathStr.startsWith('assetActivities.')) {
    return true
  }

  return false
}

/**
 * 判断字段是否不属于当前数据源类型
 * 这些字段通常是查询根级别的字段，不是数据源对象本身的字段
 */
function isFieldForDifferentDataSource(fieldPath: string[], dataSourceType: 'token' | 'pool' | 'portfolio'): boolean {
  const firstSegment = fieldPath[0]
  const pathStr = fieldPath.join('.')

  if (dataSourceType === 'token') {
    // Token 数据源不应该包含这些查询根级别的字段
    return firstSegment === 'portfolios' ||
           firstSegment === 'v2Pair' ||
           firstSegment === 'v3Pool' ||
           firstSegment === 'v4Pool' ||
           // Portfolio 相关字段
           firstSegment === 'denominatedValue' ||
           firstSegment === 'tokenProjectMarket' ||
           // 查询根级别的字段（不是 Token 数据源的一部分）
           firstSegment === 'tokenProjects' ||  // TokenProjects 查询返回 TokenProject 数组
           firstSegment === 'nftCollections' ||  // NFT 相关查询
           firstSegment === 'nftAssets' ||  // NFT 相关查询
           firstSegment === 'eth' ||  // ETH 特殊查询字段
           firstSegment === 'searchTokens' ||  // 搜索查询（返回 Token 数组，但字段路径不同）
           firstSegment === 'topTokens' ||  // Top tokens 查询
           // TokenBalance/TokenTransfer 相关字段（这些是其他类型的字段，不是 Token 本身的字段）
           firstSegment === 'quantity' ||  // TokenBalance.quantity, TokenTransfer.quantity
           firstSegment === 'tokenStandard' ||  // TokenBalance.tokenStandard, TokenTransfer.tokenStandard
           firstSegment === 'asset' ||  // TokenTransfer.asset (指向 Token，但不是 Token 数据源本身的字段)
           firstSegment === 'sender' ||  // TokenTransfer.sender
           firstSegment === 'recipient' ||  // TokenTransfer.recipient
           firstSegment === 'direction' ||  // TokenTransfer.direction
           firstSegment === 'transactedValue' ||  // TokenTransfer.transactedValue
           firstSegment === 'isHidden' ||  // TokenBalance.isHidden
           firstSegment === 'approvedAddress' ||  // TokenApproval.approvedAddress
           firstSegment === 'nftStandard' ||  // NFTApproval.nftStandard
           firstSegment === 'nftApprovedForAll' ||  // NftApproveForAll 相关
           // 嵌套在 project.tokens 数组中的 token 字段（这些是数组元素，不是 Token 数据源本身的字段）
           (firstSegment === 'token' && fieldPath.length > 1 && !['id', 'chain', 'address', 'symbol', 'name', 'decimals'].includes(fieldPath[1])) ||
           // TokenBalance 相关字段
           pathStr.startsWith('tokenBalances.') ||
           // NFT 相关字段
           pathStr.startsWith('nftBalances.') ||
           pathStr.startsWith('ownedAsset.') ||
           pathStr.startsWith('collection.')
  } else if (dataSourceType === 'portfolio') {
    // Portfolio 数据源不应该包含这些查询根级别的字段
    return firstSegment === 'token' ||
           firstSegment === 'tokens' ||
           firstSegment === 'v2Pair' ||
           firstSegment === 'v3Pool' ||
           firstSegment === 'v4Pool' ||
           firstSegment === 'tokenProjects' ||
           firstSegment === 'nftCollections' ||
           firstSegment === 'nftAssets' ||
           firstSegment === 'eth' ||
           firstSegment === 'searchTokens' ||
           firstSegment === 'topTokens' ||
           // TokenTransfer/TokenApproval 相关字段
           firstSegment === 'sender' ||
           firstSegment === 'recipient' ||
           firstSegment === 'direction' ||
           firstSegment === 'transactedValue' ||
           firstSegment === 'approvedAddress' ||
           // NFT 相关字段（Portfolio 数据源主要关注 tokenBalances，不包含 nftBalances）
           firstSegment === 'nftBalances' ||
           pathStr.startsWith('nftBalances.') ||
           // 活动相关字段（assetActivities 不是 Portfolio 数据源的核心字段）
           firstSegment === 'assetActivities' ||
           pathStr.startsWith('assetActivities.') ||
           // Portfolio 查询根级别的字段（但 portfolios 本身是 Portfolio 数组，所以 portfolios.id 等是有效的）
           // 注意：portfolios 查询返回 Portfolio 数组，所以 portfolios.id 等字段是有效的
           // 但单独的 portfolios 字段名（没有子字段）不应该出现在 Portfolio 数据源中
           (firstSegment === 'portfolios' && fieldPath.length === 1)
  } else if (dataSourceType === 'pool') {
    // Pool 数据源不应该包含这些字段
    return firstSegment === 'portfolios' ||
           firstSegment === 'denominatedValue' ||
           firstSegment === 'tokenProjectMarket' ||
           // 查询根级别的字段
           firstSegment === 'tokenProjects' ||
           firstSegment === 'nftCollections' ||
           firstSegment === 'nftAssets' ||
           firstSegment === 'eth' ||
           firstSegment === 'searchTokens' ||
           firstSegment === 'topTokens' ||
           // token0/token1 的嵌套字段中，markets 是 resolver 生成的
           (pathStr.includes('.project.markets') || pathStr.includes('.markets'))
  }

  return false
}

/**
 * 验证 Token 数据源
 */
function validateTokenDataSource(
  token: LocalTokenDataSource,
  requiredFields: FieldPath[]
): { valid: boolean; missingFields: string[]; warnings: string[] } {
  const missingFields: string[] = []
  const warnings: string[] = []

  for (const field of requiredFields) {
    // 跳过不属于 Token 数据源的字段
    if (isFieldForDifferentDataSource(field.path, 'token')) {
      continue
    }

    // 跳过由 resolver 生成的字段
    if (isResolverGeneratedField(field.path)) {
      continue
    }

    // 只验证必需字段
    if (field.isRequired) {
      // 特殊处理：如果字段路径包含可选父字段，需要先检查父字段是否存在
      // 例如：project.logo.id - 如果 project 不存在，则不需要验证 logo.id
      // 例如：market.priceHigh52W.value - 如果 market 或 priceHigh52W 不存在，则不需要验证 value
      if (field.path.length > 1) {
        // 检查可选父字段
        const parentPath = field.path.slice(0, -1)
        const parentField = parentPath[0]

        // project 是可选的，如果不存在则跳过其子字段的验证
        if (parentField === 'project' && !token.project) {
          continue
        }

        // market 是可选的，如果不存在则跳过其子字段的验证
        if (parentField === 'market' && !token.market) {
          continue
        }

        // project.logo 是可选的，如果不存在则跳过 logo 的子字段验证
        if (field.path.length >= 3 && field.path[0] === 'project' && field.path[1] === 'logo') {
          if (!token.project?.logo) {
            continue
          }
        }

        // market.priceHigh52W 和 market.priceLow52W 是可选的，如果不存在则跳过其子字段验证
        if (field.path.length >= 3 && field.path[0] === 'market') {
          const marketField = field.path[1]
          if ((marketField === 'priceHigh52W' || marketField === 'priceLow52W') && !token.market?.[marketField]) {
            continue
          }
        }
      }

      if (!hasFieldPath(token, field.path)) {
        missingFields.push(field.path.join('.'))
      }
    }
  }

  // 特殊检查：如果查询了 market，确保有 market 字段（但 market 的子字段可能由 resolver 生成）
  const hasMarketQuery = requiredFields.some(f => f.path[0] === 'market' && f.path.length === 1)
  if (hasMarketQuery && !token.market) {
    warnings.push('Query requires market data but token.market is missing')
  }

  // 特殊检查：如果查询了 project，确保有 project 字段（但 project 的子字段可能由 resolver 生成）
  const hasProjectQuery = requiredFields.some(f => f.path[0] === 'project' && f.path.length === 1)
  if (hasProjectQuery && !token.project) {
    warnings.push('Query requires project data but token.project is missing')
  }

  return {
    valid: missingFields.length === 0,
    missingFields,
    warnings,
  }
}

/**
 * 验证 Portfolio 数据源
 */
function validatePortfolioDataSource(
  portfolio: LocalPortfolioDataSource,
  requiredFields: FieldPath[]
): { valid: boolean; missingFields: string[]; warnings: string[] } {
  const missingFields: string[] = []
  const warnings: string[] = []

  // 如果没有 requiredFields，直接返回有效
  if (requiredFields.length === 0) {
    return { valid: true, missingFields: [], warnings: [] }
  }

  for (const field of requiredFields) {
    // 跳过不属于 Portfolio 数据源的字段
    if (isFieldForDifferentDataSource(field.path, 'portfolio')) {
      continue
    }

    // 跳过由 resolver 生成的字段
    if (isResolverGeneratedField(field.path)) {
      continue
    }

    // 只验证必需字段
    if (field.isRequired && !hasFieldPath(portfolio, field.path)) {
      missingFields.push(field.path.join('.'))
    }
  }

  // 特殊检查：如果查询了 tokenBalances，确保有 tokenBalances 字段
  const hasTokenBalancesQuery = requiredFields.some(f => f.path[0] === 'tokenBalances' && f.path.length === 1)
  if (hasTokenBalancesQuery && (!portfolio.tokenBalances || !Array.isArray(portfolio.tokenBalances))) {
    warnings.push('Query requires tokenBalances but portfolio.tokenBalances is missing or not an array')
  }

  // 特殊检查：如果查询了 tokensTotalDenominatedValue，确保有该字段（可能由 resolver 生成）
  const hasTotalValueQuery = requiredFields.some(f => f.path[0] === 'tokensTotalDenominatedValue')
  if (hasTotalValueQuery && !portfolio.totalValueUSD) {
    warnings.push('Query requires tokensTotalDenominatedValue but portfolio.totalValueUSD is missing (may be resolver-generated)')
  }

  return {
    valid: missingFields.length === 0,
    missingFields,
    warnings,
  }
}

/**
 * 验证 Pool 数据源
 */
function validatePoolDataSource(
  pool: LocalPoolDataSource,
  requiredFields: FieldPath[]
): { valid: boolean; missingFields: string[]; warnings: string[] } {
  const missingFields: string[] = []
  const warnings: string[] = []

  // 如果没有 requiredFields，直接返回有效
  if (requiredFields.length === 0) {
    return { valid: true, missingFields: [], warnings: [] }
  }

  // 获取 protocolVersion（必须存在，不提供默认值）
  const protocolVersion = pool.protocolVersion
  if (!protocolVersion) {
    warnings.push('Pool 缺少 protocolVersion 字段')
    return {
      valid: false,
      missingFields: ['protocolVersion'],
      warnings,
    }
  }

  const isV4 = protocolVersion === 'V4'
  const isV3 = protocolVersion === 'V3'
  const isV2 = protocolVersion === 'V2'

  for (const field of requiredFields) {
    // 跳过不属于 Pool 数据源的字段
    if (isFieldForDifferentDataSource(field.path, 'pool')) {
      continue
    }

    // 跳过由 resolver 生成的字段
    if (isResolverGeneratedField(field.path)) {
      continue
    }

    // 根据 protocolVersion 过滤字段
    const fieldName = field.path[0]

    // V4Pool 特有字段：poolId, hook, rewardsCampaign
    if (fieldName === 'poolId' || fieldName === 'hook' || fieldName === 'rewardsCampaign') {
      if (!isV4) {
        // V3Pool 和 V2Pair 不应该有这些字段
        continue
      }
    }

    // V3Pool/V2Pair 特有字段：address（V4Pool 使用 poolId）
    if (fieldName === 'address') {
      if (isV4) {
        // V4Pool 使用 poolId 而不是 address
        continue
      }
      // V3Pool 和 V2Pair 必须有 address
      if ((isV3 || isV2) && field.isRequired) {
        let fieldPath = field.path
        if ('address' in pool) {
          fieldPath = ['address', ...fieldPath.slice(1)]
        } else if ('id' in pool) {
          // 某些数据源可能使用 id 作为 address
          fieldPath = ['id', ...fieldPath.slice(1)]
        }
        if (!hasFieldPath(pool, fieldPath)) {
          missingFields.push(field.path.join('.'))
        }
        continue
      }
    }

    // 处理 Pool 的特殊字段名
    let fieldPath = field.path

    // V4Pool 使用 poolId 而不是 address
    if (fieldPath[0] === 'address' && (isV3 || isV2)) {
      // V3Pool/V2Pair 使用 address 或 id
      if ('address' in pool) {
        fieldPath = ['address', ...fieldPath.slice(1)]
      } else if ('id' in pool) {
        // 某些数据源可能使用 id 作为 address
        fieldPath = ['id', ...fieldPath.slice(1)]
      }
    }

    // V4Pool 的 poolId 字段（必需）
    if (fieldPath[0] === 'poolId' && isV4) {
      if (!hasFieldPath(pool, fieldPath)) {
        if (field.isRequired) {
          missingFields.push(field.path.join('.'))
        }
      }
      continue
    }

    // V4Pool 的可选字段：hook, rewardsCampaign
    // 注意：totalLiquidityPercentChange24h 由 resolver 生成，已在 isResolverGeneratedField 中处理
    if ((fieldName === 'hook' || fieldName === 'rewardsCampaign') && isV4) {
      // 这些字段是可选的，只在必需时才验证
      // 但如果父字段不存在，则跳过子字段的验证
      if (field.isRequired) {
        // 如果字段路径长度 > 1，说明是子字段（如 hook.id, rewardsCampaign.id）
        // 需要先检查父字段是否存在
        if (field.path.length > 1) {
          const parentField = field.path[0]
          // 检查父字段是否存在（hook 或 rewardsCampaign）
          const parentExists = hasFieldPath(pool, [parentField])
          if (!parentExists) {
            // 父字段不存在，跳过子字段验证（因为父字段是可选的）
            continue
          }
        } else {
          // 如果验证的是 hook 或 rewardsCampaign 本身，且它们是可选的，则跳过
          // 因为它们在 schema 中是可选的（没有 ! 标记）
          continue
        }
        // 父字段存在，验证子字段
        if (!hasFieldPath(pool, fieldPath)) {
          missingFields.push(field.path.join('.'))
        }
      }
      continue
    }

    // V3Pool/V2Pair 的可选字段处理
    // 注意：totalLiquidityPercentChange24h 由 resolver 生成，已在 isResolverGeneratedField 中处理
    // ticks 也由 resolver 生成，已在 isResolverGeneratedField 中处理

    // 其他字段的验证
    if (field.isRequired && !hasFieldPath(pool, fieldPath)) {
      missingFields.push(field.path.join('.'))
    }
  }

  return {
    valid: missingFields.length === 0,
    missingFields,
    warnings,
  }
}

/**
 * 验证选项
 */
interface ValidationOptions {
  /** 样本大小（用于验证的数据项数量） */
  sampleSize?: number
  /** 是否显示详细信息 */
  verbose?: boolean
  /** 是否只检查必需字段 */
  requiredOnly?: boolean
  /** 是否显示字段建议 */
  showSuggestions?: boolean
  /** 最小覆盖率阈值（0-1），低于此值会显示警告 */
  minCoverageThreshold?: number
}

/**
 * 生成字段建议
 * 根据缺失字段提供修复建议
 */
function generateFieldSuggestions(
  missingFields: Map<string, { count: number; isRequired: boolean; type: string }>,
  dataSourceType: 'token' | 'pool' | 'portfolio'
): string[] {
  const suggestions: string[] = []

  // 按必需性和出现频率排序
  const sortedFields = Array.from(missingFields.entries())
    .sort((a, b) => {
      if (a[1].isRequired !== b[1].isRequired) {
        return a[1].isRequired ? -1 : 1
      }
      return b[1].count - a[1].count
    })

  // 只显示前 5 个最重要的缺失字段的建议
  const topFields = sortedFields.slice(0, 5)

  if (topFields.length > 0) {
    topFields.forEach(([field, info], index) => {
      const fieldParts = field.split('.')
      const suggestion = generateSingleFieldSuggestion(fieldParts, info.type, dataSourceType)
      if (suggestion) {
        suggestions.push(`    ${index + 1}. ${field} (${info.isRequired ? '必需' : '可选'}):`)
        suggestions.push(`       ${suggestion}`)
      }
    })
  }

  return suggestions
}

/**
 * 生成单个字段的修复建议
 */
function generateSingleFieldSuggestion(
  fieldPath: string[],
  fieldType: string,
  dataSourceType: 'token' | 'pool' | 'portfolio'
): string | null {
  const lastField = fieldPath[fieldPath.length - 1]
  const parentPath = fieldPath.slice(0, -1)
  const fieldPathStr = fieldPath.join('.')

  // 根据数据源类型提供特定建议
  if (dataSourceType === 'token') {
    // Token 特定字段建议
    if (fieldPathStr === 'id') {
      return `添加 Token ID 字段 (格式: "chainId:address", 例如: "1:0x...")`
    }
    if (fieldPathStr === 'chain') {
      return `添加链标识符字段 (例如: "ETHEREUM", "POLYGON")`
    }
    if (fieldPathStr === 'address') {
      return `添加 Token 地址字段 (格式: 0x..., 原生 Token 可以为 null)`
    }
    if (fieldPathStr.startsWith('market.')) {
      return `添加 Token 市场数据对象 "${fieldPathStr}" (可能由 resolver 生成，检查是否需要添加到数据源)`
    }
    if (fieldPathStr.startsWith('project.')) {
      return `添加 Token 项目数据对象 "${fieldPathStr}" (可能由 resolver 生成，检查是否需要添加到数据源)`
    }
  } else if (dataSourceType === 'pool') {
    // Pool 特定字段建议
    if (fieldPathStr === 'id') {
      return `添加 Pool ID 字段 (格式: "chainId:address" 或 "chainId:poolId")`
    }
    if (fieldPathStr === 'address' || fieldPathStr === 'poolId') {
      return `添加 Pool 地址/ID 字段 (V2/V3 使用 address, V4 使用 poolId)`
    }
    if (fieldPathStr === 'protocolVersion') {
      return `添加协议版本字段 (必需: "V2", "V3", 或 "V4")`
    }
    if (fieldPathStr.startsWith('token0.') || fieldPathStr.startsWith('token1.')) {
      return `确保 Pool 的 ${fieldPathStr.split('.')[0]} 对象存在，并添加字段 "${fieldPathStr.split('.').slice(1).join('.')}"`
    }
    if (fieldPathStr.startsWith('transactions.')) {
      return `添加 Pool 交易数据 "${fieldPathStr}" (可能由 resolver 生成)`
    }
  } else if (dataSourceType === 'portfolio') {
    // Portfolio 特定字段建议
    if (fieldPathStr === 'id') {
      return `添加 Portfolio ID 字段 (格式: "portfolio_ownerAddress")`
    }
    if (fieldPathStr === 'ownerAddress') {
      return `添加所有者地址字段 (格式: 0x...)`
    }
    if (fieldPathStr.startsWith('tokenBalances.')) {
      const tokenBalanceField = fieldPathStr.replace('tokenBalances.', '')
      if (tokenBalanceField === 'id') {
        return `为每个 tokenBalance 添加 ID 字段 (格式: "ownerAddress_tokenSymbol")`
      }
      if (tokenBalanceField === 'quantity') {
        return `为每个 tokenBalance 添加数量字段 (类型: String, 表示代币数量)`
      }
      if (tokenBalanceField.startsWith('denominatedValue.')) {
        return `为每个 tokenBalance 添加计价价值对象 "${tokenBalanceField}" (包含 value 和 currency)`
      }
      if (tokenBalanceField.startsWith('token.')) {
        return `为每个 tokenBalance 添加 token 对象 "${tokenBalanceField}" (包含 id, address, chain, symbol 等)`
      }
      if (tokenBalanceField.startsWith('tokenProjectMarket.')) {
        return `添加 tokenProjectMarket 对象 "${tokenBalanceField}" (可能由 resolver 生成)`
      }
      return `为 tokenBalances 数组中的每个元素添加字段 "${tokenBalanceField}"`
    }
    if (fieldPathStr.startsWith('tokensTotalDenominatedValue.')) {
      return `添加总价值字段 "${fieldPathStr}" (可能由 resolver 从 tokenBalances 计算生成)`
    }
  }

  // 通用字段类型建议
  if (fieldType === 'ID' || lastField === 'id') {
    return `添加唯一标识符字段 "${fieldPathStr}"`
  }

  if (fieldType === 'String' || fieldType === 'ID') {
    if (lastField === 'chain') {
      return `添加链标识符字段 "${fieldPathStr}" (例如: "ETHEREUM", "POLYGON")`
    }
    if (lastField === 'address') {
      return `添加地址字段 "${fieldPathStr}" (格式: 0x...)`
    }
    return `添加字符串字段 "${fieldPathStr}"`
  }

  if (fieldType === 'Int' || fieldType === 'Float') {
    return `添加数值字段 "${fieldPathStr}" (类型: ${fieldType})`
  }

  if (fieldType.includes('[') || fieldType.includes('Connection')) {
    return `添加数组/连接字段 "${fieldPathStr}" (类型: ${fieldType})`
  }

  // 对于嵌套对象，提供结构建议
  if (parentPath.length > 0) {
    return `确保父对象 "${parentPath.join('.')}" 存在，并添加字段 "${lastField}"`
  }

  return `添加字段 "${fieldPathStr}" (类型: ${fieldType})`
}

/**
 * 主验证函数
 */
function validateDataSourceWithGraphQL(options: ValidationOptions = {}) {
  const {
    sampleSize = 10,
    verbose = false,
    requiredOnly = false,
    showSuggestions = true,
    minCoverageThreshold = 0.8,
  } = options
  console.log('='.repeat(80))
  console.log('数据源结构验证 - 基于前端 GraphQL 查询')
  console.log('='.repeat(80))
  if (verbose) {
    console.log(`选项: sampleSize=${sampleSize}, verbose=${verbose}, requiredOnly=${requiredOnly}`)
  }
  console.log()

  // 1. 自动扫描并加载所有前端 GraphQL 查询文件
  console.log('📂 加载前端 GraphQL 查询文件...')

  /**
   * 递归扫描目录下的所有 .graphql 文件
   */
  function scanGraphQLFiles(dir: string, fileList: string[] = []): string[] {
    if (!fs.existsSync(dir)) {
      return fileList
    }

    const files = fs.readdirSync(dir, { withFileTypes: true })
    for (const file of files) {
      const filePath = path.join(dir, file.name)
      if (file.isDirectory()) {
        // 递归扫描子目录（如 nft 目录）
        scanGraphQLFiles(filePath, fileList)
      } else if (file.isFile() && file.name.endsWith('.graphql')) {
        fileList.push(filePath)
      }
    }
    return fileList
  }

  const graphqlFiles: string[] = []

  // 扫描 web 目录及其子目录（包括 nft 目录）下的所有 .graphql 文件
  const webGraphQLDir = path.join(FRONTEND_GRAPHQL_DIR, 'web')
  const webFiles = scanGraphQLFiles(webGraphQLDir)
  graphqlFiles.push(...webFiles)

  // 添加根目录下的 queries.graphql 文件
  const queriesGraphQLFile = path.join(FRONTEND_GRAPHQL_DIR, 'queries.graphql')
  if (fs.existsSync(queriesGraphQLFile)) {
    graphqlFiles.push(queriesGraphQLFile)
  }

  // 按文件路径排序，确保输出顺序一致
  graphqlFiles.sort()

  // 注意：schema.graphql 已经在 parseSchemaFields() 中使用，不需要在这里解析
  // queries.ts 是 TypeScript 文件，不包含 GraphQL 查询定义，不需要解析

  // 0. 解析 GraphQL Schema，提取字段必需性信息
  console.log('📋 解析 GraphQL Schema...')
  const schemaMap = parseSchemaFields()
  if (verbose) {
    console.log(`  已解析 ${schemaMap.size} 个字段定义`)
  }
  console.log()

  const allQueries: Array<{ file: string; name: string; fields: FieldPath[] }> = []
  const allFragments: Array<{ file: string; name: string; fields: FieldPath[] }> = []

  for (const file of graphqlFiles) {
    if (fs.existsSync(file)) {
      console.log(`  ✓ ${path.relative(process.cwd(), file)}`)
      const { queries, fragments } = parseGraphQLFile(file, schemaMap)
      allQueries.push(...queries.map(q => ({ file, ...q })))
      allFragments.push(...fragments.map(f => ({ file, ...f })))
    } else {
      console.log(`  ⚠ ${path.relative(process.cwd(), file)} (not found)`)
    }
  }

  console.log(`\n找到 ${allQueries.length} 个查询，${allFragments.length} 个片段\n`)

  // 2. 提取 Token 相关字段
  // 过滤掉不相关的查询（如 TokenProjects, NFT 相关查询等）
  const tokenQueries = allQueries.filter(q => {
    // 排除明确的非 Token 查询
    if (q.name.includes('TokenProjects') ||
        q.name.includes('Nft') ||
        q.name.includes('Collection') ||
        q.name.includes('Portfolio') ||
        q.name.includes('Transaction') ||
        q.name.includes('Activity') ||  // Activity 查询包含 TokenBalance/TokenTransfer
        q.name.includes('TokenTransfer') ||
        q.name.includes('TokenBalance') ||
        q.name.includes('TokenApproval') ||
        q.name.includes('OnRamp')) {
      return false
    }

    // 检查查询是否包含 TokenBalance/TokenTransfer/TokenApproval 相关字段
    const hasTokenBalanceFields = q.fields.some(f =>
      f.path[0] === 'quantity' ||
      f.path[0] === 'tokenStandard' ||
      f.path[0] === 'asset' ||
      f.path[0] === 'sender' ||
      f.path[0] === 'recipient' ||
      f.path[0] === 'approvedAddress'
    )
    if (hasTokenBalanceFields) {
      return false
    }

    // 包含 Token 相关字段的查询
    return q.name.includes('Token') ||
           q.name.includes('Search') ||
           q.fields.some(f => {
             const firstField = f.path[0]
             // 只包含真正的 Token 查询字段，排除查询根级别的字段
             return (firstField === 'token' || firstField === 'tokens') &&
                    !isFieldForDifferentDataSource(f.path, 'token')
           })
  })

  // 使用 Map 存储字段路径和对应的 FieldPath 信息
  const tokenFieldsMap = new Map<string, FieldPath>()
  for (const query of tokenQueries) {
    for (const field of query.fields) {
      // 跳过不属于 Token 数据源的字段
      if (isFieldForDifferentDataSource(field.path, 'token')) {
        continue
      }

      // 处理不同的查询结构
      let fieldPath: string[] = []

      if (field.path[0] === 'token') {
        // token { ... } 结构
        fieldPath = field.path.slice(1)
      } else if (field.path[0] === 'tokens') {
        // tokens { ... } 结构（可能是数组查询）
        fieldPath = field.path.slice(1)
      } else if (field.path[0] === 'searchTokens' || field.path[0] === 'topTokens') {
        // searchTokens/topTokens 返回 Token 数组，但字段路径应该从第二个元素开始
        // 这些查询的结构通常是：searchTokens { edges { node { ...TokenFields } } }
        // 或者直接：searchTokens { ...TokenFields }
        if (field.path.length > 1) {
          // 检查是否是 edges.node 结构
          if (field.path[1] === 'edges' && field.path[2] === 'node') {
            fieldPath = field.path.slice(3)
          } else {
            fieldPath = field.path.slice(1)
          }
        } else {
          continue // 跳过只有查询名的字段
        }
      } else {
        // 可能是 fragment 中的字段或其他结构
        // 检查是否是嵌套的 token { ... } 结构（如 TokenBalance.token { id }）
        if (field.path[0] === 'token' && field.path.length > 1) {
          // 提取 token 内部的字段
          fieldPath = field.path.slice(1)
        } else {
          // 直接使用字段路径（可能是 Token fragment 中的字段）
          fieldPath = field.path
        }
      }

      if (fieldPath.length > 0) {
        // 再次检查字段是否属于 Token 数据源（过滤掉误提取的字段）
        if (isFieldForDifferentDataSource(fieldPath, 'token')) {
          continue
        }

        const pathKey = fieldPath.join('.')
        // 如果已存在，保留 isRequired 为 true 的版本（更严格）
        if (!tokenFieldsMap.has(pathKey) || field.isRequired) {
          tokenFieldsMap.set(pathKey, {
            path: fieldPath,
            type: field.type,
            isRequired: field.isRequired,
          })
        }
      }
    }
  }

  // 也从 fragments 中提取 Token 字段
  for (const fragment of allFragments) {
    // 只处理 Token 相关的 fragment（排除 NFT、Portfolio、TokenBalance、TokenTransfer、TokenApproval 等）
    if (fragment.name.includes('Token') &&
        !fragment.name.includes('Nft') &&
        !fragment.name.includes('Collection') &&
        !fragment.name.includes('Portfolio') &&
        !fragment.name.includes('TokenBalance') &&
        !fragment.name.includes('TokenTransfer') &&
        !fragment.name.includes('TokenApproval') &&
        !fragment.name.includes('OnRamp') &&
        !fragment.name.includes('AssetActivity')) {
      for (const field of fragment.fields) {
        // 跳过不属于 Token 数据源的字段
        if (isFieldForDifferentDataSource(field.path, 'token')) {
          continue
        }

        // Fragment 中的字段路径可能需要转换
        // 如果 fragment 是 Token 类型的，字段路径应该直接使用
        // 如果 fragment 中有嵌套的 token { ... }，需要提取内部字段
        let fieldPath: string[] = field.path

        // 检查是否是嵌套的 token 字段（如 TokenBalance.token { id }）
        // 这种情况下，fragment 可能包含 token { ... } 结构
        // 但由于我们已经过滤了 TokenBalance 相关的 fragment，这里应该主要是 Token 类型的 fragment
        if (fieldPath[0] === 'token' && fieldPath.length > 1) {
          // 提取 token 内部的字段
          fieldPath = fieldPath.slice(1)
        }

        if (fieldPath.length > 0) {
          const pathKey = fieldPath.join('.')
          if (!tokenFieldsMap.has(pathKey) || field.isRequired) {
            tokenFieldsMap.set(pathKey, {
              path: fieldPath,
              type: field.type,
              isRequired: field.isRequired,
            })
          }
        }
      }
    }
  }

  const tokenFields = Array.from(tokenFieldsMap.values())

  if (verbose) {
    console.log('📋 Token 查询字段:')
    tokenFields.sort((a, b) => a.path.join('.').localeCompare(b.path.join('.'))).forEach(field => {
      const marker = field.isRequired ? '!' : ' '
      console.log(`  ${marker} ${field.path.join('.')} (${field.type})`)
    })
    console.log()
  } else {
    console.log(`📋 找到 ${tokenFields.length} 个 Token 查询字段\n`)
  }

  // 3. 验证本地 Token 数据
  console.log('🔍 验证本地 Token 数据...')

  // 优先使用统一数据源
  let tokens: LocalTokenDataSource[] = []
  let dataSourceType = ''

  if (fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    try {
      const unifiedData = JSON.parse(
        fs.readFileSync(UNIFIED_DATA_SOURCE_PATH, 'utf-8')
      )
      if (unifiedData.tokens && Array.isArray(unifiedData.tokens)) {
        tokens = unifiedData.tokens
        dataSourceType = 'unifiedDataSource.json'
        console.log(`  📦 使用统一数据源: ${path.relative(process.cwd(), UNIFIED_DATA_SOURCE_PATH)}`)
      }
    } catch (error) {
      console.log(`  ⚠ 无法读取统一数据源: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // 回退到原有数据源
  if (tokens.length === 0 && fs.existsSync(LOCAL_TOKENS_PATH)) {
    tokens = JSON.parse(
      fs.readFileSync(LOCAL_TOKENS_PATH, 'utf-8')
    )
    dataSourceType = 'localTokens.json'
    console.log(`  📦 使用原有数据源: ${path.relative(process.cwd(), LOCAL_TOKENS_PATH)}`)
  }

  if (tokens.length > 0) {
    console.log(`  检查 ${tokens.length} 个 tokens (来源: ${dataSourceType})...`)

    let validCount = 0
    let invalidCount = 0
    const allMissingFields = new Map<string, { count: number; isRequired: boolean; type: string }>()
    const allWarnings: string[] = []
    const fieldCoverage = new Map<string, { found: number; total: number }>()

    // 根据 requiredOnly 选项决定检查哪些字段
    const fieldsToCheck: FieldPath[] = requiredOnly
      ? tokenFields.filter(field => field.isRequired)
      : tokenFields

    // 初始化字段覆盖率统计
    for (const field of fieldsToCheck) {
      const pathKey = field.path.join('.')
      fieldCoverage.set(pathKey, { found: 0, total: 0 })
    }

    // 检查样本
    const actualSampleSize = Math.min(sampleSize, tokens.length)
    for (let i = 0; i < actualSampleSize; i++) {
      const token = tokens[i]

      const validation = validateTokenDataSource(token, fieldsToCheck)

      // 更新字段覆盖率统计
      // 只统计真正需要验证的字段（排除 resolver 生成和不同数据源的字段）
      for (const field of fieldsToCheck) {
        // 跳过不属于 Token 数据源的字段
        if (isFieldForDifferentDataSource(field.path, 'token')) {
          continue
        }

        // 跳过由 resolver 生成的字段
        if (isResolverGeneratedField(field.path)) {
          continue
        }

        // 跳过可选父字段的子字段（如果父字段不存在）
        // 例如：project.logo.id - 如果 project.logo 不存在，则跳过
        if (field.path.length > 1) {
          const parentPath = field.path.slice(0, -1)
          const parentField = parentPath[0]

          // project 是可选的，如果不存在则跳过其子字段的统计
          if (parentField === 'project' && !token.project) {
            continue
          }

          // project.logo 是可选的，如果不存在则跳过 logo 的子字段统计
          if (field.path.length >= 3 && field.path[0] === 'project' && field.path[1] === 'logo') {
            if (!token.project?.logo) {
              continue
            }
          }

          // market 是可选的，如果不存在则跳过其子字段的统计
          if (parentField === 'market' && !token.market) {
            continue
          }

          // market.priceHigh52W 和 market.priceLow52W 是可选的，如果不存在则跳过其子字段统计
          if (field.path.length >= 3 && field.path[0] === 'market') {
            const marketField = field.path[1]
            if ((marketField === 'priceHigh52W' || marketField === 'priceLow52W') && !token.market?.[marketField]) {
              continue
            }
          }
        }

        const pathKey = field.path.join('.')
        const coverage = fieldCoverage.get(pathKey)!
        coverage.total++
        if (hasFieldPath(token, field.path)) {
          coverage.found++
        } else {
          // 记录缺失的字段（包括可选字段），用于覆盖率报告
          const fieldInfo = tokenFields.find(f => f.path.join('.') === pathKey)
          if (fieldInfo) {
            const existing = allMissingFields.get(pathKey)
            if (existing) {
              existing.count++
            } else {
              allMissingFields.set(pathKey, {
                count: 1,
                isRequired: fieldInfo.isRequired,
                type: fieldInfo.type
              })
            }
          }
        }
      }

      if (validation.valid) {
        validCount++
        if (verbose && i < 3) {
          console.log(`    ✓ Token ${i + 1}: ${token.symbol || token.name || 'Unknown'} - 验证通过`)
        }
      } else {
        invalidCount++
        validation.missingFields.forEach(field => {
          const fieldInfo = tokenFields.find(f => f.path.join('.') === field)
          const existing = allMissingFields.get(field)
          if (existing) {
            existing.count++
          } else {
            allMissingFields.set(field, {
              count: 1,
              isRequired: fieldInfo?.isRequired ?? false,
              type: fieldInfo?.type ?? 'Unknown'
            })
          }
        })
        if (verbose && i < 3) {
          console.log(`    ✗ Token ${i + 1}: ${token.symbol || token.name || 'Unknown'} - 缺失字段: ${validation.missingFields.join(', ')}`)
        }
      }
      allWarnings.push(...validation.warnings)
    }

    console.log(`  ✓ 有效: ${validCount}/${actualSampleSize}`)
    console.log(`  ✗ 无效: ${invalidCount}/${actualSampleSize}`)

    // 计算字段覆盖率
    const requiredFieldsCount = fieldsToCheck.filter(f => f.isRequired).length
    const optionalFieldsCount = fieldsToCheck.filter(f => !f.isRequired).length
    const coveredRequiredFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return field?.isRequired && coverage.found === coverage.total
      }).length
    const coveredOptionalFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return !field?.isRequired && coverage.found === coverage.total
      }).length

    const requiredCoverage = requiredFieldsCount > 0 ? (coveredRequiredFields / requiredFieldsCount) : 1
    const optionalCoverage = optionalFieldsCount > 0 ? (coveredOptionalFields / optionalFieldsCount) : 1

    console.log(`\n  字段覆盖率:`)
    console.log(`    必需字段: ${coveredRequiredFields}/${requiredFieldsCount} (${(requiredCoverage * 100).toFixed(1)}%)`)
    console.log(`    可选字段: ${coveredOptionalFields}/${optionalFieldsCount} (${(optionalCoverage * 100).toFixed(1)}%)`)

    // 检查覆盖率是否低于阈值
    if (requiredCoverage < minCoverageThreshold) {
      console.log(`\n  ⚠ 警告: 必需字段覆盖率 (${(requiredCoverage * 100).toFixed(1)}%) 低于阈值 (${(minCoverageThreshold * 100).toFixed(0)}%)`)
    }

    // 过滤出真正缺失的字段（覆盖率 < 100%）
    const trulyMissingFields = Array.from(allMissingFields.entries()).filter(([pathKey, info]) => {
      const coverage = fieldCoverage.get(pathKey)
      if (!coverage || coverage.total === 0) return false
      const fieldCoveragePercent = coverage.found / coverage.total
      return fieldCoveragePercent < 1.0 // 只显示覆盖率 < 100% 的字段
    })

    if (trulyMissingFields.length > 0) {
      const displayCount = verbose ? trulyMissingFields.length : 10
      console.log(`\n  缺失字段统计 (显示前 ${displayCount} 个):`)
      trulyMissingFields
        .sort((a, b) => {
          // 先按是否必需排序，再按覆盖率排序（缺失更多的优先）
          if (a[1].isRequired !== b[1].isRequired) {
            return a[1].isRequired ? -1 : 1
          }
          const coverageA = fieldCoverage.get(a[0])
          const coverageB = fieldCoverage.get(b[0])
          const percentA = coverageA ? coverageA.found / coverageA.total : 0
          const percentB = coverageB ? coverageB.found / coverageB.total : 0
          return percentA - percentB // 覆盖率低的优先
        })
        .slice(0, displayCount)
        .forEach(([field, info]) => {
          const coverage = fieldCoverage.get(field)
          const coveragePercent = coverage ? ((coverage.found / coverage.total) * 100).toFixed(1) : '0.0'
          const requiredMarker = info.isRequired ? '!' : ' '
          console.log(`    ${requiredMarker} ${field} (${info.type}): ${coverage?.found || 0}/${coverage?.total || 0} (${coveragePercent}%)`)
        })
      if (!verbose && trulyMissingFields.length > 10) {
        console.log(`    ... 还有 ${trulyMissingFields.length - 10} 个缺失字段`)
      }
    }

    if (allWarnings.length > 0) {
      const displayCount = verbose ? allWarnings.length : 5
      console.log(`\n  警告 (显示前 ${displayCount} 个):`)
      Array.from(new Set(allWarnings)).slice(0, displayCount).forEach(warning => {
        console.log(`    - ${warning}`)
      })
      if (!verbose && allWarnings.length > 5) {
        console.log(`    ... 还有 ${allWarnings.length - 5} 个警告`)
      }
    }

    // 显示字段建议
    if (showSuggestions && allMissingFields.size > 0) {
      const suggestions = generateFieldSuggestions(allMissingFields, 'token')
      if (suggestions.length > 0) {
        suggestions.forEach(suggestion => console.log(suggestion))
      }
    }
  } else {
    console.log(`  ⚠ 未找到 Token 数据源 (已检查: unifiedDataSource.json, localTokens.json)`)
  }

  console.log()

  // 4. 提取 Pool 相关字段
  const poolQueries = allQueries.filter(q =>
    q.name.includes('Pool') ||
    q.name.includes('Pair') ||
    q.fields.some(f => f.path[0] === 'v3Pool' || f.path[0] === 'v4Pool' || f.path[0] === 'v2Pair')
  )

  // 使用 Map 存储字段路径和对应的 FieldPath 信息
  const poolFieldsMap = new Map<string, FieldPath>()
  for (const query of poolQueries) {
    for (const field of query.fields) {
      // 提取 pool 相关字段
      const poolIndex = field.path.findIndex(p =>
        p === 'v3Pool' || p === 'v4Pool' || p === 'v2Pair'
      )
      if (poolIndex >= 0) {
        const fieldPath = field.path.slice(poolIndex + 1)
        if (fieldPath.length > 0) {
          const pathKey = fieldPath.join('.')
          // 如果已存在，保留 isRequired 为 true 的版本（更严格）
          if (!poolFieldsMap.has(pathKey) || field.isRequired) {
            poolFieldsMap.set(pathKey, {
              path: fieldPath,
              type: field.type,
              isRequired: field.isRequired,
            })
          }
        }
      }
    }
  }

  const poolFields = Array.from(poolFieldsMap.values())

  if (verbose) {
    console.log('📋 Pool 查询字段:')
    poolFields.sort((a, b) => a.path.join('.').localeCompare(b.path.join('.'))).forEach(field => {
      const marker = field.isRequired ? '!' : ' '
      console.log(`  ${marker} ${field.path.join('.')} (${field.type})`)
    })
    console.log()
  } else {
    console.log(`📋 找到 ${poolFields.length} 个 Pool 查询字段\n`)
  }

  // 5. 验证本地 Pool 数据
  console.log('🔍 验证本地 Pool 数据...')

  // 优先使用统一数据源
  let pools: LocalPoolDataSource[] = []
  let poolDataSourceType = ''

  if (fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    try {
      const unifiedData = JSON.parse(
        fs.readFileSync(UNIFIED_DATA_SOURCE_PATH, 'utf-8')
      )
      if (unifiedData.pools && Array.isArray(unifiedData.pools)) {
        pools = unifiedData.pools
        poolDataSourceType = 'unifiedDataSource.json'
        console.log(`  📦 使用统一数据源: ${path.relative(process.cwd(), UNIFIED_DATA_SOURCE_PATH)}`)
      }
    } catch (error) {
      console.log(`  ⚠ 无法读取统一数据源: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // 回退到原有数据源
  if (pools.length === 0 && fs.existsSync(LOCAL_POOLS_PATH)) {
    pools = JSON.parse(
      fs.readFileSync(LOCAL_POOLS_PATH, 'utf-8')
    )
    poolDataSourceType = 'localPools.json'
    console.log(`  📦 使用原有数据源: ${path.relative(process.cwd(), LOCAL_POOLS_PATH)}`)
  }

  if (pools.length > 0) {
    console.log(`  检查 ${pools.length} 个 pools (来源: ${poolDataSourceType})...`)

    let validCount = 0
    let invalidCount = 0
    const allMissingFields = new Map<string, { count: number; isRequired: boolean; type: string }>()
    const fieldCoverage = new Map<string, { found: number; total: number }>()

    // 根据 requiredOnly 选项决定检查哪些字段
    const fieldsToCheck: FieldPath[] = requiredOnly
      ? poolFields.filter(field => field.isRequired)
      : poolFields

    // 初始化字段覆盖率统计
    for (const field of fieldsToCheck) {
      const pathKey = field.path.join('.')
      fieldCoverage.set(pathKey, { found: 0, total: 0 })
    }

    // 检查样本
    const actualSampleSize = Math.min(sampleSize, pools.length)
    for (let i = 0; i < actualSampleSize; i++) {
      const pool = pools[i]

      const validation = validatePoolDataSource(pool, fieldsToCheck)

      // 更新字段覆盖率统计
      // 只统计真正需要验证的字段（排除 resolver 生成和不同数据源的字段）
      // 获取 protocolVersion 信息（在循环外获取，避免重复计算）
      const protocolVersion = pool.protocolVersion
      const isV4 = protocolVersion === 'V4'
      const isV3 = protocolVersion === 'V3'
      const isV2 = protocolVersion === 'V2'

      for (const field of fieldsToCheck) {
        // 跳过不属于 Pool 数据源的字段
        if (isFieldForDifferentDataSource(field.path, 'pool')) {
          continue
        }

        // 跳过由 resolver 生成的字段
        if (isResolverGeneratedField(field.path)) {
          continue
        }

        // 根据 protocolVersion 过滤字段
        if (protocolVersion) {
          const fieldName = field.path[0]

          // V4Pool 特有字段：poolId, hook, rewardsCampaign
          if (fieldName === 'poolId' || fieldName === 'hook' || fieldName === 'rewardsCampaign') {
            if (!isV4) {
              continue // 不统计 V3/V2 不应该有的字段
            }
          }

          // V3Pool/V2Pair 特有字段：address（V4Pool 使用 poolId）
          if (fieldName === 'address' && isV4) {
            continue // 不统计 V4 不应该有的字段
          }

          // 确保 V3/V2 Pool 统计 address 字段（如果查询中有）
          // V4 Pool 使用 poolId，所以 address 字段对 V4 无效
          if (fieldName === 'address' && !isV3 && !isV2) {
            continue // 对于非 V3/V2 的 Pool，不统计 address 字段
          }
        }

        const pathKey = field.path.join('.')
        const coverage = fieldCoverage.get(pathKey)!
        coverage.total++

        // 检查字段是否存在（考虑字段路径转换）
        let fieldPath = field.path
        if (protocolVersion) {
          // V4Pool 使用 poolId 而不是 address
          // V3Pool/V2Pair 使用 address 或 id
          if (fieldPath[0] === 'address' && (isV3 || isV2)) {
            if ('address' in pool) {
              fieldPath = ['address', ...fieldPath.slice(1)]
            } else if ('id' in pool) {
              fieldPath = ['id', ...fieldPath.slice(1)]
            }
          }
        }

        // 跳过可选父字段的子字段（如果父字段不存在）
        // 例如：rewardsCampaign.id - 如果 rewardsCampaign 不存在，则跳过
        if (fieldPath.length > 1) {
          const parentField = fieldPath[0]
          // 检查是否是 V4 Pool 的可选字段（hook, rewardsCampaign）
          if ((parentField === 'hook' || parentField === 'rewardsCampaign') && protocolVersion === 'V4') {
            // 检查父字段是否存在
            if (!hasFieldPath(pool, [parentField])) {
              // 父字段不存在，跳过子字段统计（因为父字段是可选的）
              continue
            }
          }
        }

        if (hasFieldPath(pool, fieldPath)) {
          coverage.found++
        } else {
          // 记录缺失的字段（包括可选字段），用于覆盖率报告
          const fieldInfo = poolFields.find(f => f.path.join('.') === pathKey)
          if (fieldInfo) {
            const existing = allMissingFields.get(pathKey)
            if (existing) {
              existing.count++
            } else {
              allMissingFields.set(pathKey, {
                count: 1,
                isRequired: fieldInfo.isRequired,
                type: fieldInfo.type
              })
            }
          }
        }
      }

      if (validation.valid) {
        validCount++
        if (verbose && i < 3) {
          const poolId = pool.id || pool.poolId || 'Unknown'
          console.log(`    ✓ Pool ${i + 1}: ${poolId} - 验证通过`)
        }
      } else {
        invalidCount++
        validation.missingFields.forEach(field => {
          // 跳过可选父字段的子字段（如果父字段不存在）
          // 例如：rewardsCampaign.id - 如果 rewardsCampaign 不存在，则跳过
          const fieldPath = field.split('.')
          if (fieldPath.length > 1) {
            const parentField = fieldPath[0]
            // 检查是否是 V4 Pool 的可选字段（hook, rewardsCampaign）
            if ((parentField === 'hook' || parentField === 'rewardsCampaign') && pool.protocolVersion === 'V4') {
              // 检查父字段是否存在
              if (!hasFieldPath(pool, [parentField])) {
                // 父字段不存在，跳过子字段统计（因为父字段是可选的）
                return
              }
            }
          }

          const fieldInfo = poolFields.find(f => f.path.join('.') === field)
          const existing = allMissingFields.get(field)
          if (existing) {
            existing.count++
          } else {
            allMissingFields.set(field, {
              count: 1,
              isRequired: fieldInfo?.isRequired ?? false,
              type: fieldInfo?.type ?? 'Unknown'
            })
          }
        })
        if (verbose && i < 3) {
          const poolId = pool.id || pool.poolId || 'Unknown'
          console.log(`    ✗ Pool ${i + 1}: ${poolId} - 缺失字段: ${validation.missingFields.join(', ')}`)
        }
      }
    }

    console.log(`  ✓ 有效: ${validCount}/${actualSampleSize}`)
    console.log(`  ✗ 无效: ${invalidCount}/${actualSampleSize}`)

    // 计算字段覆盖率
    const requiredFieldsCount = fieldsToCheck.filter(f => f.isRequired).length
    const optionalFieldsCount = fieldsToCheck.filter(f => !f.isRequired).length
    const coveredRequiredFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return field?.isRequired && coverage.found === coverage.total
      }).length
    const coveredOptionalFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return !field?.isRequired && coverage.found === coverage.total
      }).length

    const requiredCoverage = requiredFieldsCount > 0 ? (coveredRequiredFields / requiredFieldsCount) : 1
    const optionalCoverage = optionalFieldsCount > 0 ? (coveredOptionalFields / optionalFieldsCount) : 1

    console.log(`\n  字段覆盖率:`)
    console.log(`    必需字段: ${coveredRequiredFields}/${requiredFieldsCount} (${(requiredCoverage * 100).toFixed(1)}%)`)
    console.log(`    可选字段: ${coveredOptionalFields}/${optionalFieldsCount} (${(optionalCoverage * 100).toFixed(1)}%)`)

    // 检查覆盖率是否低于阈值
    if (requiredCoverage < minCoverageThreshold) {
      console.log(`\n  ⚠ 警告: 必需字段覆盖率 (${(requiredCoverage * 100).toFixed(1)}%) 低于阈值 (${(minCoverageThreshold * 100).toFixed(0)}%)`)
    }

    // 过滤出真正缺失的字段（覆盖率 < 100%）
    const trulyMissingFields = Array.from(allMissingFields.entries()).filter(([pathKey, info]) => {
      const coverage = fieldCoverage.get(pathKey)
      if (!coverage || coverage.total === 0) return false
      const fieldCoveragePercent = coverage.found / coverage.total
      return fieldCoveragePercent < 1.0 // 只显示覆盖率 < 100% 的字段
    })

    if (trulyMissingFields.length > 0) {
      const displayCount = verbose ? trulyMissingFields.length : 10
      console.log(`\n  缺失字段统计 (显示前 ${displayCount} 个):`)
      trulyMissingFields
        .sort((a, b) => {
          // 先按是否必需排序，再按覆盖率排序（缺失更多的优先）
          if (a[1].isRequired !== b[1].isRequired) {
            return a[1].isRequired ? -1 : 1
          }
          const coverageA = fieldCoverage.get(a[0])
          const coverageB = fieldCoverage.get(b[0])
          const percentA = coverageA ? coverageA.found / coverageA.total : 0
          const percentB = coverageB ? coverageB.found / coverageB.total : 0
          return percentA - percentB // 覆盖率低的优先
        })
        .slice(0, displayCount)
        .forEach(([field, info]) => {
          const coverage = fieldCoverage.get(field)
          const coveragePercent = coverage ? ((coverage.found / coverage.total) * 100).toFixed(1) : '0.0'
          const requiredMarker = info.isRequired ? '!' : ' '
          console.log(`    ${requiredMarker} ${field} (${info.type}): ${coverage?.found || 0}/${coverage?.total || 0} (${coveragePercent}%)`)
        })
      if (!verbose && trulyMissingFields.length > 10) {
        console.log(`    ... 还有 ${trulyMissingFields.length - 10} 个缺失字段`)
      }
    }

    // 显示字段建议
    if (showSuggestions && trulyMissingFields.length > 0) {
      const suggestions = generateFieldSuggestions(allMissingFields, 'pool')
      if (suggestions.length > 0) {
        suggestions.forEach(suggestion => console.log(suggestion))
      }
    }
  } else {
    console.log(`  ⚠ 未找到 Pool 数据源 (已检查: unifiedDataSource.json, localPools.json)`)
  }

  // 6. 提取 Portfolio 相关字段
  const portfolioQueries = allQueries.filter(q => {
    // 只包含真正的 Portfolio 查询，排除 NFT 和活动相关的查询
    return (q.name.includes('Portfolio') && !q.name.includes('Nft') && !q.name.includes('Activity')) ||
           (q.fields.some(f => f.path[0] === 'portfolios') &&
            !q.fields.some(f => f.path[0] === 'nftBalances' || f.path[0] === 'assetActivities'))
  })

  const portfolioFieldsMap = new Map<string, FieldPath>()
  for (const query of portfolioQueries) {
    for (const field of query.fields) {
      // 处理 portfolios 查询结构
      let fieldPath: string[] = []

      if (field.path[0] === 'portfolios') {
        // portfolios { ... } 结构
        fieldPath = field.path.slice(1)
      } else {
        // 可能是 fragment 中的字段
        fieldPath = field.path
      }

      // 过滤掉不属于 Portfolio 数据源的字段
      // 特别排除 nftBalances 和 assetActivities 相关字段
      if (fieldPath.length > 0 &&
          !isFieldForDifferentDataSource(fieldPath, 'portfolio') &&
          !fieldPath[0].startsWith('nftBalances') &&
          !fieldPath[0].startsWith('assetActivities')) {
        const pathKey = fieldPath.join('.')

        // 尝试从 schema 获取字段类型
        let fieldType = field.type
        if (fieldType === 'Unknown' || !fieldType) {
          // 从 schema 中获取 Portfolio 类型的字段类型
          if (fieldPath.length === 1) {
            const fieldName = fieldPath[0]
            fieldType = getFieldTypeFromSchema('Portfolio', fieldName, schemaMap) || inferTypeFromFieldName(fieldName)
          } else if (fieldPath.length > 1) {
            // 对于嵌套字段，尝试推断类型
            const firstField = fieldPath[0]
            if (firstField === 'tokenBalances') {
              // tokenBalances 是 [TokenBalance] 类型
              if (fieldPath.length === 1) {
                fieldType = '[TokenBalance]'
              } else {
                // tokenBalances.xxx 是 TokenBalance 类型的字段
                const tokenBalanceField = fieldPath[1]
                fieldType = getFieldTypeFromSchema('TokenBalance', tokenBalanceField, schemaMap) || inferTypeFromFieldName(tokenBalanceField)
              }
            } else {
              fieldType = inferTypeFromFieldName(fieldPath[fieldPath.length - 1])
            }
          }
        }

        // 如果已存在，保留 isRequired 为 true 的版本（更严格）
        if (!portfolioFieldsMap.has(pathKey) || field.isRequired) {
          portfolioFieldsMap.set(pathKey, {
            path: fieldPath,
            type: fieldType,
            isRequired: field.isRequired,
          })
        }
      }
    }
  }

  // 也从 fragments 中提取 Portfolio 字段
  for (const fragment of allFragments) {
    if (fragment.name.includes('Portfolio') ||
        fragment.name.includes('TokenBalance') && !fragment.name.includes('TokenTransfer')) {
      for (const field of fragment.fields) {
        // 处理 TokenBalance 相关字段（这些是 Portfolio.tokenBalances 的子字段）
        let fieldPath: string[] = []

        if (fragment.name.includes('TokenBalance')) {
          // TokenBalance fragment 的字段应该作为 tokenBalances 的子字段
          fieldPath = ['tokenBalances', ...field.path]
        } else {
          fieldPath = field.path
        }

        // 过滤掉不属于 Portfolio 数据源的字段
        // 特别排除 nftBalances 和 assetActivities 相关字段
        if (fieldPath.length > 0 &&
            !isFieldForDifferentDataSource(fieldPath, 'portfolio') &&
            !fieldPath[0].startsWith('nftBalances') &&
            !fieldPath[0].startsWith('assetActivities')) {
          const pathKey = fieldPath.join('.')

          // 尝试从 schema 获取字段类型
          let fieldType = field.type
          if (fieldType === 'Unknown' || !fieldType) {
            // 从 schema 中获取字段类型
            if (fieldPath.length === 1) {
              const fieldName = fieldPath[0]
              // 如果是 tokenBalances，从 Portfolio 类型获取
              if (fieldName === 'tokenBalances') {
                fieldType = getFieldTypeFromSchema('Portfolio', fieldName, schemaMap) || '[TokenBalance]'
              } else {
                fieldType = getFieldTypeFromSchema('Portfolio', fieldName, schemaMap) || inferTypeFromFieldName(fieldName)
              }
            } else if (fieldPath.length > 1) {
              // 对于嵌套字段，尝试推断类型
              const firstField = fieldPath[0]
              if (firstField === 'tokenBalances') {
                // tokenBalances.xxx 是 TokenBalance 类型的字段
                const tokenBalanceField = fieldPath[1]
                fieldType = getFieldTypeFromSchema('TokenBalance', tokenBalanceField, schemaMap) || inferTypeFromFieldName(tokenBalanceField)
              } else {
                fieldType = inferTypeFromFieldName(fieldPath[fieldPath.length - 1])
              }
            }
          }

          if (!portfolioFieldsMap.has(pathKey) || field.isRequired) {
            portfolioFieldsMap.set(pathKey, {
              path: fieldPath,
              type: fieldType,
              isRequired: field.isRequired,
            })
          }
        }
      }
    }
  }

  const portfolioFields = Array.from(portfolioFieldsMap.values())

  if (verbose && portfolioFields.length > 0) {
    console.log('\n📋 Portfolio 查询字段:')
    portfolioFields.sort((a, b) => a.path.join('.').localeCompare(b.path.join('.'))).forEach(field => {
      const marker = field.isRequired ? '!' : ' '
      console.log(`  ${marker} ${field.path.join('.')} (${field.type})`)
    })
    console.log()
  } else if (portfolioFields.length > 0) {
    console.log(`\n📋 找到 ${portfolioFields.length} 个 Portfolio 查询字段\n`)
  }

  // 7. 验证 Portfolio 数据（如果存在）
  console.log('🔍 验证本地 Portfolio 数据...')

  // 优先使用统一数据源
  let portfolios: LocalPortfolioDataSource[] = []
  let portfolioDataSourceType = ''

  if (fs.existsSync(UNIFIED_DATA_SOURCE_PATH)) {
    try {
      const unifiedData = JSON.parse(
        fs.readFileSync(UNIFIED_DATA_SOURCE_PATH, 'utf-8')
      )
      if (unifiedData.portfolios && Array.isArray(unifiedData.portfolios)) {
        portfolios = unifiedData.portfolios
        portfolioDataSourceType = 'unifiedDataSource.json'
        console.log(`  📦 使用统一数据源: ${path.relative(process.cwd(), UNIFIED_DATA_SOURCE_PATH)}`)
      }
    } catch (error) {
      console.log(`  ⚠ 无法读取统一数据源: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  // 回退到原有数据源
  if (portfolios.length === 0 && fs.existsSync(LOCAL_PORTFOLIOS_PATH)) {
    try {
      portfolios = JSON.parse(
        fs.readFileSync(LOCAL_PORTFOLIOS_PATH, 'utf-8')
      )
      portfolioDataSourceType = 'localPortfolios.json'
      console.log(`  📦 使用原有数据源: ${path.relative(process.cwd(), LOCAL_PORTFOLIOS_PATH)}`)
    } catch (error) {
      console.log(`  ⚠ 无法解析 Portfolio 文件: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  if (portfolios.length > 0 && portfolioFields.length > 0) {
    console.log(`  检查 ${portfolios.length} 个 portfolios (来源: ${portfolioDataSourceType})...`)

    let validCount = 0
    let invalidCount = 0
    const allMissingFields = new Map<string, { count: number; isRequired: boolean; type: string }>()
    const allWarnings: string[] = []
    const fieldCoverage = new Map<string, { found: number; total: number }>()

    // 根据 requiredOnly 选项决定检查哪些字段
    const fieldsToCheck: FieldPath[] = requiredOnly
      ? portfolioFields.filter(field => field.isRequired)
      : portfolioFields

    // 初始化字段覆盖率统计
    for (const field of fieldsToCheck) {
      const pathKey = field.path.join('.')
      fieldCoverage.set(pathKey, { found: 0, total: 0 })
    }

    // 检查样本
    const actualSampleSize = Math.min(sampleSize, portfolios.length)
    for (let i = 0; i < actualSampleSize; i++) {
      const portfolio = portfolios[i]

      const validation = validatePortfolioDataSource(portfolio, fieldsToCheck)

      // 更新字段覆盖率统计
      for (const field of fieldsToCheck) {
        // 跳过不属于 Portfolio 数据源的字段
        if (isFieldForDifferentDataSource(field.path, 'portfolio')) {
          continue
        }

        // 跳过由 resolver 生成的字段
        if (isResolverGeneratedField(field.path)) {
          continue
        }

        const pathKey = field.path.join('.')
        const coverage = fieldCoverage.get(pathKey)!
        coverage.total++
        if (hasFieldPath(portfolio, field.path)) {
          coverage.found++
        } else {
          // 记录缺失的字段（包括可选字段），用于覆盖率报告
          const fieldInfo = portfolioFields.find(f => f.path.join('.') === pathKey)
          if (fieldInfo) {
            const existing = allMissingFields.get(pathKey)
            if (existing) {
              existing.count++
            } else {
              allMissingFields.set(pathKey, {
                count: 1,
                isRequired: fieldInfo.isRequired,
                type: fieldInfo.type
              })
            }
          }
        }
      }

      if (validation.valid) {
        validCount++
        if (verbose && i < 3) {
          console.log(`    ✓ Portfolio ${i + 1}: ${portfolio.ownerAddress || 'Unknown'} - 验证通过`)
        }
      } else {
        invalidCount++
        validation.missingFields.forEach(field => {
          const fieldInfo = portfolioFields.find(f => f.path.join('.') === field)
          const existing = allMissingFields.get(field)
          if (existing) {
            existing.count++
          } else {
            allMissingFields.set(field, {
              count: 1,
              isRequired: fieldInfo?.isRequired ?? false,
              type: fieldInfo?.type ?? 'Unknown'
            })
          }
        })
        if (verbose && i < 3) {
          console.log(`    ✗ Portfolio ${i + 1}: ${portfolio.ownerAddress || 'Unknown'} - 缺失字段: ${validation.missingFields.join(', ')}`)
        }
      }
      allWarnings.push(...validation.warnings)
    }

    console.log(`  ✓ 有效: ${validCount}/${actualSampleSize}`)
    console.log(`  ✗ 无效: ${invalidCount}/${actualSampleSize}`)

    // 计算字段覆盖率
    const requiredFieldsCount = fieldsToCheck.filter(f => f.isRequired).length
    const optionalFieldsCount = fieldsToCheck.filter(f => !f.isRequired).length
    const coveredRequiredFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return field?.isRequired && coverage.found === coverage.total
      }).length
    const coveredOptionalFields = Array.from(fieldCoverage.entries())
      .filter(([pathKey, coverage]) => {
        const field = fieldsToCheck.find(f => f.path.join('.') === pathKey)
        return !field?.isRequired && coverage.found === coverage.total
      }).length

    const requiredCoverage = requiredFieldsCount > 0 ? (coveredRequiredFields / requiredFieldsCount) : 1
    const optionalCoverage = optionalFieldsCount > 0 ? (coveredOptionalFields / optionalFieldsCount) : 1

    console.log(`\n  字段覆盖率:`)
    console.log(`    必需字段: ${coveredRequiredFields}/${requiredFieldsCount} (${(requiredCoverage * 100).toFixed(1)}%)`)
    console.log(`    可选字段: ${coveredOptionalFields}/${optionalFieldsCount} (${(optionalCoverage * 100).toFixed(1)}%)`)

    // 检查覆盖率是否低于阈值
    if (requiredCoverage < minCoverageThreshold) {
      console.log(`\n  ⚠ 警告: 必需字段覆盖率 (${(requiredCoverage * 100).toFixed(1)}%) 低于阈值 (${(minCoverageThreshold * 100).toFixed(0)}%)`)
    }

    // 过滤出真正缺失的字段（覆盖率 < 100%）
    const trulyMissingFields = Array.from(allMissingFields.entries()).filter(([pathKey, info]) => {
      const coverage = fieldCoverage.get(pathKey)
      if (!coverage || coverage.total === 0) return false
      const fieldCoveragePercent = coverage.found / coverage.total
      return fieldCoveragePercent < 1.0 // 只显示覆盖率 < 100% 的字段
    })

    if (trulyMissingFields.length > 0) {
      const displayCount = verbose ? trulyMissingFields.length : 10
      console.log(`\n  缺失字段统计 (显示前 ${displayCount} 个):`)
      trulyMissingFields
        .sort((a, b) => {
          // 先按是否必需排序，再按覆盖率排序（缺失更多的优先）
          if (a[1].isRequired !== b[1].isRequired) {
            return a[1].isRequired ? -1 : 1
          }
          const coverageA = fieldCoverage.get(a[0])
          const coverageB = fieldCoverage.get(b[0])
          const percentA = coverageA ? coverageA.found / coverageA.total : 0
          const percentB = coverageB ? coverageB.found / coverageB.total : 0
          return percentA - percentB // 覆盖率低的优先
        })
        .slice(0, displayCount)
        .forEach(([field, info]) => {
          const coverage = fieldCoverage.get(field)
          const coveragePercent = coverage ? ((coverage.found / coverage.total) * 100).toFixed(1) : '0.0'
          const requiredMarker = info.isRequired ? '!' : ' '
          console.log(`    ${requiredMarker} ${field} (${info.type}): ${coverage?.found || 0}/${coverage?.total || 0} (${coveragePercent}%)`)
        })
      if (!verbose && trulyMissingFields.length > 10) {
        console.log(`    ... 还有 ${trulyMissingFields.length - 10} 个缺失字段`)
      }
    }

    // 显示修复建议
    if (trulyMissingFields.length > 0 && options.showSuggestions !== false) {
      console.log(`\n  字段修复建议:`)
      // 将数组转换为 Map
      const missingFieldsMap = new Map<string, { count: number; isRequired: boolean; type: string }>()
      for (const [field, info] of trulyMissingFields.slice(0, 5)) {
        missingFieldsMap.set(field, info)
      }
      const suggestions = generateFieldSuggestions(missingFieldsMap, 'portfolio')
      suggestions.forEach((suggestion) => {
        console.log(suggestion)
      })
      if (trulyMissingFields.length > 5) {
        console.log(`    ... 还有 ${trulyMissingFields.length - 5} 个字段需要修复`)
      }
    }

    if (allWarnings.length > 0 && verbose) {
      console.log(`\n  警告:`)
      allWarnings.slice(0, 10).forEach(warning => {
        console.log(`    ⚠ ${warning}`)
      })
      if (allWarnings.length > 10) {
        console.log(`    ... 还有 ${allWarnings.length - 10} 个警告`)
      }
    }
  } else if (portfolios.length > 0) {
    console.log(`  找到 ${portfolios.length} 个 portfolios (来源: ${portfolioDataSourceType})`)
    console.log(`  ⚠ 未找到 Portfolio 相关的 GraphQL 查询字段`)
  } else {
    console.log(`  ⚠ 未找到 Portfolio 数据源 (已检查: unifiedDataSource.json, localPortfolios.json)`)
  }

  console.log()
  console.log('='.repeat(80))
  console.log('✅ 验证完成')
  console.log('='.repeat(80))
}

// 运行验证
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('validateDataSourceWithGraphQL.ts') ||
    process.argv[1]?.endsWith('validateDataSourceWithGraphQL.js')) {
  try {
    // 解析命令行参数
    const args = process.argv.slice(2)
    const options: ValidationOptions = {
      sampleSize: 10,
      verbose: false,
      requiredOnly: false,
    }

    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--sample-size' && args[i + 1]) {
        options.sampleSize = parseInt(args[i + 1], 10) || 10
        i++
      } else if (args[i] === '--verbose' || args[i] === '-v') {
        options.verbose = true
      } else if (args[i] === '--required-only') {
        options.requiredOnly = true
      } else if (args[i] === '--no-suggestions') {
        options.showSuggestions = false
      } else if (args[i] === '--min-coverage' && args[i + 1]) {
        options.minCoverageThreshold = parseFloat(args[i + 1]) || 0.8
        i++
      } else if (args[i] === '--help' || args[i] === '-h') {
        console.log(`
用法: tsx validateDataSourceWithGraphQL.ts [选项]

选项:
  --sample-size <数量>      验证的样本数量（默认: 10）
  --verbose, -v              显示详细信息
  --required-only            只检查必需字段
  --no-suggestions           不显示字段修复建议
  --min-coverage <阈值>      最小覆盖率阈值 0-1（默认: 0.8）
  --help, -h                 显示此帮助信息

示例:
  tsx validateDataSourceWithGraphQL.ts
  tsx validateDataSourceWithGraphQL.ts --sample-size 50
  tsx validateDataSourceWithGraphQL.ts --verbose --sample-size 100
  tsx validateDataSourceWithGraphQL.ts --min-coverage 0.9
        `)
        process.exit(0)
      }
    }

    validateDataSourceWithGraphQL(options)
  } catch (error) {
    console.error('验证过程中发生错误:', error)
    if (error instanceof Error) {
      console.error('错误详情:', error.message)
      if (error.stack) {
        console.error('堆栈:', error.stack)
      }
    }
    process.exit(1)
  }
}

export {
  validateDataSourceWithGraphQL,
  parseGraphQLFile,
  extractFieldsFromSelectionSet,
  parseSchemaFields,
  getFieldRequiredFromSchema,
  inferQueryReturnType,
  inferTypeFromPath,
  type ValidationOptions,
  type FieldPath,
  type FragmentDefinition,
  type SchemaFieldMap,
  type SchemaFieldInfo,
}

