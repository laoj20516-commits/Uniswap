/**
 * 从 GraphQL Schema + 前端查询自动生成数据源接口
 *
 * 输入: packages/uniswap 下 schema.graphql 及所有 .graphql 文件
 * 输出: server/src/web/dataSourceInterfaces.generated.ts
 *
 * 用法: npx tsx server/src/scripts/generateDataSourceInterfaces.ts
 * 或:   yarn generate:data-source-interfaces
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import { extractAllDataSourceFields, REST_ARRAY_ROOTS } from './graphqlDataSourceExtractor.js'
import type { FieldPath } from './graphqlDataSourceExtractor.js'
import { GRAPHQL_SCALAR_TO_TS } from '../types/scalars.js'
import { GraphQLTypename } from '../types/graphqlTypename.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const OUTPUT_FILE = path.resolve(__dirname, '../web/dataSourceInterfaces.generated.ts')

/** GraphQL 对象类型名集合（用于区分标量 vs 对象） */
const GRAPHQL_OBJECT_TYPENAMES = new Set(Object.values(GraphQLTypename))

function graphqlToTs(gqlType: string, isRequired: boolean): string {
  const base = (gqlType.replace(/^\[|\]$|!$/g, '') || '').trim()
  const isArray = gqlType.includes('[')
  const ts = GRAPHQL_SCALAR_TO_TS[base] ?? 'unknown'
  return isArray ? `${ts}[]` : ts
}

/**
 * 判断 GraphQL 类型是否为标量（非对象类型）
 * 使用 GraphQLTypename 准确区分：在 typename 枚举中的视为对象类型
 */
function isScalar(gqlType: string): boolean {
  const base = (gqlType.replace(/^\[|\]$|!$/g, '') || '').trim()
  if (base in GRAPHQL_SCALAR_TO_TS) return true
  if (GRAPHQL_OBJECT_TYPENAMES.has(base as GraphQLTypename)) return false
  return base.endsWith('Connection') || base.endsWith('Edge')
}

interface TreeNode {
  path: string[]
  fields: Map<string, { type: string; isRequired: boolean; gqlType: string; isArray: boolean }>
  children: Map<string, TreeNode>
}

function buildTree(_prefix: string, fieldPaths: Map<string, FieldPath>): TreeNode {
  const root: TreeNode = { path: [], fields: new Map(), children: new Map() }

  for (const [, fp] of fieldPaths) {
    if (fp.path.length === 0) continue
    let node = root
    for (let i = 0; i < fp.path.length; i++) {
      const seg = fp.path[i]
      const isLast = i === fp.path.length - 1
      if (!node.children.has(seg) && !node.fields.has(seg)) {
        if (isLast) {
          const gqlType = fp.type
          const isArr = gqlType.includes('[')
          const scalar = isScalar(gqlType)
          node.fields.set(seg, {
            type: scalar ? graphqlToTs(gqlType, fp.isRequired) : '',
            isRequired: fp.isRequired,
            gqlType,
            isArray: isArr,
          })
        } else {
          node.children.set(seg, { path: [...node.path, seg], fields: new Map(), children: new Map() })
        }
      }
      if (!isLast) {
        if (!node.children.has(seg)) {
          node.children.set(seg, { path: [...node.path, seg], fields: new Map(), children: new Map() })
        }
        node = node.children.get(seg)!
      }
    }
  }
  return root
}

function interfaceName(prefix: string, path: string[]): string {
  if (path.length === 0) return prefix
  return `${prefix}_${path.join('_')}`.replace(/[^a-zA-Z0-9_]/g, '_')
}

/** 将 source 的 fields/children 合并到 target，以实际并集为准（target 优先保留已有值） */
function mergeNodeContent(source: TreeNode, target: TreeNode) {
  for (const [k, v] of source.fields) {
    if (!target.fields.has(k)) target.fields.set(k, v)
  }
  for (const [k, child] of source.children) {
    const t = target.children.get(k)
    if (t) {
      mergeNodeContent(child, t)
    } else {
      target.children.set(k, cloneNode(child))
    }
  }
}

/** 深拷贝 TreeNode（不含循环引用） */
function cloneNode(n: TreeNode): TreeNode {
  const c: TreeNode = { path: [...n.path], fields: new Map(n.fields), children: new Map() }
  for (const [k, ch] of n.children) c.children.set(k, cloneNode(ch))
  return c
}

/** token0/token1 合并为实际并集后，token1 及其子孙复用 token0 的接口名 */
function buildTokenAliasMap(prefix: string, node: TreeNode, map: Map<string, string>) {
  const token0 = node.children.get('token0')
  const token1 = node.children.get('token1')
  if (token0 && token1) {
    mergeNodeContent(token1, token0)
    mergeNodeContent(token0, token1)
    addTokenPairAliases(prefix, token0, token1, map)
  }
  for (const [, child] of node.children) {
    buildTokenAliasMap(prefix, child, map)
  }
}

function addTokenPairAliases(prefix: string, token0: TreeNode, token1: TreeNode, map: Map<string, string>) {
  const name0 = interfaceName(prefix, token0.path)
  const name1 = interfaceName(prefix, token1.path)
  map.set(name1, name0)
  for (const [k, c1] of token1.children) {
    const c0 = token0.children.get(k)
    if (c0) addTokenPairAliases(prefix, c0, c1, map)
  }
}

/** 需要引入的 dataSource.types 类型（用于生成 import） */
const USED_DATA_SOURCE_TYPES = new Set<string>()

/**
 * 对特定字段路径使用 dataSource.types 中的类型引用，获得更强类型约束
 */
function getTypeRefOverride(interfacePathStr: string, fieldName: string): string | null {
  if (fieldName === 'safetyLevel' && (interfacePathStr.includes('project') || interfacePathStr.includes('token'))) {
    USED_DATA_SOURCE_TYPES.add('SafetyLevel')
    return 'SafetyLevel'
  }
  if (!interfacePathStr.includes('protectionInfo')) return null
  if (fieldName === 'result') {
    USED_DATA_SOURCE_TYPES.add('ProtectionResult')
    return 'ProtectionResult'
  }
  if (fieldName === 'attackTypes') {
    USED_DATA_SOURCE_TYPES.add('ProtectionAttackType')
    return 'ProtectionAttackType[]'
  }
  return null
}

/** 可选字段类型后缀：? 已隐含 undefined，不再冗余添加 | undefined */
function optSuffix(isRequired: boolean): string {
  return isRequired ? '' : '?'
}

function emitNode(
  prefix: string,
  node: TreeNode,
  out: string[],
  seen: Set<string>,
  skipFieldNames?: Set<string>,
  tokenAliasMap?: Map<string, string>
) {
  const name = interfaceName(prefix, node.path)
  if (seen.has(name)) return
  if (tokenAliasMap?.has(name)) return // token1 复用 token0，跳过
  seen.add(name)

  for (const [, child] of node.children) {
    emitNode(prefix, child, out, seen, skipFieldNames, tokenAliasMap)
  }

  const lines: string[] = []
  const interfacePathStr = interfaceName(prefix, node.path)
  for (const [fieldName, meta] of node.fields) {
    if (skipFieldNames?.has(fieldName)) continue
    let tsType: string
    const typeRefOverride = getTypeRefOverride(interfacePathStr, fieldName)
    if (typeRefOverride) {
      tsType = typeRefOverride
    } else {
      const child = node.children.get(fieldName)
      const hasChildStructure = child && (child.children.size > 0 || child.fields.size > 0)
      const preferChild =
        hasChildStructure &&
        (meta.type === 'unknown[]' ||
          meta.type === 'unknown' ||
          !meta.type ||
          (fieldName === 'descriptionTranslations' && meta.type === 'string')) // descriptionTranslations 应为对象，非 string
      if (meta.type && !preferChild) {
        tsType = meta.type
      } else if (preferChild) {
        let childName = interfaceName(prefix, child!.path)
        if (tokenAliasMap?.has(childName)) childName = tokenAliasMap.get(childName)!
        const useArray = fieldName === 'edges' || fieldName === 'tokens' || meta.isArray
        tsType = useArray ? `${childName}[]` : childName
      } else {
        tsType = graphqlToTs(meta.gqlType || 'String', meta.isRequired)
      }
    }
    lines.push(`  ${fieldName}${optSuffix(meta.isRequired)}: ${tsType}`)
  }
  for (const [childName, childNode] of node.children) {
    if (node.fields.has(childName) || skipFieldNames?.has(childName)) continue
    let childInterface = interfaceName(prefix, childNode.path)
    if (tokenAliasMap?.has(childInterface)) childInterface = tokenAliasMap.get(childInterface)!
    const childMeta = node.fields.get(childName)
    const hasStructure = childNode.children.size > 0 || childNode.fields.size > 0
    const childIsArray =
      childName === 'edges' || // GraphQL connections 约定: edges 始终为数组
      childName === 'tokens' || // TokenProject.tokens: [Token!]!
      (childNode.fields.size > 0 && Array.from(childNode.fields.values()).some((f) => f.isArray))
    const tsType = hasStructure
      ? (childIsArray ? `${childInterface}[]` : childInterface)
      : graphqlToTs(childMeta?.gqlType ?? 'String', childMeta?.isRequired ?? false)
    if (!lines.some((l) => l.startsWith(`  ${childName}`))) {
      lines.push(`  ${childName}${optSuffix(childMeta?.isRequired ?? false)}: ${tsType}`)
    }
  }

  out.push(`export interface ${name} {`)
  out.push(...lines.sort())
  out.push('}')
  out.push('')
}

function generateForDataSource(prefix: string, fields: Map<string, FieldPath>, skipFieldNames?: Set<string>): string[] {
  const tree = buildTree(prefix, fields)
  const tokenAliasMap = new Map<string, string>()
  buildTokenAliasMap(prefix, tree, tokenAliasMap)
  const out: string[] = []
  const seen = new Set<string>()
  function walk(node: TreeNode) {
    for (const [, c] of node.children) walk(c)
    emitNode(prefix, node, out, seen, skipFieldNames, tokenAliasMap)
  }
  walk(tree)
  return out
}

function generateRest(restFields: Map<string, FieldPath>): { interfaces: string[]; rootFields: string[] } {
  const byRoot = new Map<string, Map<string, FieldPath>>()
  for (const [key, fp] of restFields) {
    const root = fp.path[0]
    if (!byRoot.has(root)) byRoot.set(root, new Map())
    const pathWithoutRoot = fp.path.length > 1 ? fp.path.slice(1) : fp.path
    byRoot.get(root)!.set(pathWithoutRoot.join('.') || key, { ...fp, path: pathWithoutRoot })
  }
  const all: string[] = []
  const rootFields: string[] = []
  for (const [root, fields] of byRoot) {
    const safe = root.replace(/[^a-zA-Z0-9]/g, '_')
    const prefix = `RestDataSourceGenerated_${safe}`
    // 跳过 Rest 根接口内的自引用字段（如 nftAssets 接口内的 nftAssets?）
    const skipFields = new Set([root])
    const ifaces = generateForDataSource(prefix, fields, skipFields)
    all.push(...ifaces)
    const isArr = REST_ARRAY_ROOTS.has(root)
    rootFields.push(`  ${root}?: ${prefix}${isArr ? '[]' : ''}`)
  }
  return { interfaces: all, rootFields }
}

function main() {
  try {
    run()
  } catch (err) {
    console.error('❌ 生成失败:', err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}

function run() {
  console.log('📂 提取前端 GraphQL 查询字段...')
  const { token, pool, portfolio, rest } = extractAllDataSourceFields()
  console.log(`  Token: ${token.size} 字段`)
  console.log(`  Pool: ${pool.size} 字段`)
  console.log(`  Portfolio: ${portfolio.size} 字段`)
  console.log(`  Rest: ${rest.size} 字段`)

  USED_DATA_SOURCE_TYPES.clear()
  const tokenCode = generateForDataSource('TokenDataSourceGenerated', token)
  const poolCode = generateForDataSource('PoolDataSourceGenerated', pool)
  const portfolioCode = generateForDataSource('PortfolioDataSourceGenerated', portfolio)
  const restResult = generateRest(rest)

  const restRoot = `export interface RestDataSourceGenerated {\n${restResult.rootFields.join('\n')}\n}`

  const dataSourceTypeImports =
    USED_DATA_SOURCE_TYPES.size > 0
      ? `import type { ${[...USED_DATA_SOURCE_TYPES].sort().join(', ')} } from '../types/dataSource.types.js'\n`
      : ''

  const header = `/**
 * 数据源接口（根据前端 GraphQL 查询自动生成）
 *
 * 生成: npx tsx server/src/scripts/generateDataSourceInterfaces.ts
 * 或:   yarn generate:data-source-interfaces
 * 请勿手动编辑。
 *
 * 覆盖: Token / Pool / Portfolio / 其余查询（NFT、Activity 等）的 DataSourceRoot。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

${dataSourceTypeImports}`

  const body = [
    header,
    ...tokenCode,
    ...poolCode,
    ...portfolioCode,
    ...restResult.interfaces,
    restRoot,
    '',
    '/** 统一根类型：直接按此类型即可覆盖所有数据源（Token / Pool / Portfolio / 其余查询） */',
    'export type DataSourceRoot =',
    '  | TokenDataSourceGenerated',
    '  | PoolDataSourceGenerated',
    '  | PortfolioDataSourceGenerated',
    '  | RestDataSourceGenerated',
  ].join('\n')

  fs.writeFileSync(OUTPUT_FILE, body, 'utf-8')
  console.log(`\n✅ 已写入: ${OUTPUT_FILE}`)
}

main()
