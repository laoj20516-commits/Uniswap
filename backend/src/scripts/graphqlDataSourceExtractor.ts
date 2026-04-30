/**
 * GraphQL 数据源字段提取 - 供 validateDataSourceWithGraphQL 与 generateDataSourceInterfaces 共用
 *
 * 从 schema + 前端查询中解析出 Token / Pool / Portfolio / Rest 各数据源所需字段。
 */

import fs from 'fs'
import path from 'path'
import { parse, visit } from 'graphql'
import type { SelectionSetNode, SelectionNode } from 'graphql'
import { getPackagesDir } from '../utils/runtimePaths.js'

export const FRONTEND_GRAPHQL_DIR = path.join(getPackagesDir(), 'uniswap', 'src', 'data', 'graphql', 'uniswap-data-api')
export const FRONTEND_SCHEMA_FILE = path.join(FRONTEND_GRAPHQL_DIR, 'schema.graphql')

export interface SchemaFieldInfo {
  isRequired: boolean
  type: string
}

export type SchemaFieldMap = Map<string, SchemaFieldInfo>

export interface FragmentDefinition {
  name: string
  typeCondition: string
  selectionSet: SelectionSetNode
}

export interface FieldPath {
  path: string[]
  type: string
  isRequired: boolean
}

function isTypeRequired(typeNode: { kind: string; type?: unknown } | null | undefined): boolean {
  if (!typeNode) {return false}
  if (typeNode.kind === 'NamedType') {return false}
  if (typeNode.kind === 'NonNullType') {return true}
  if (typeNode.kind === 'ListType') {return isTypeRequired((typeNode as { type: unknown }).type as { kind: string })}
  return false
}

function getTypeString(typeNode: { kind: string; name?: { value: string }; type?: unknown } | null | undefined): string {
  if (!typeNode) {return 'Unknown'}
  if (typeNode.kind === 'NamedType') {return (typeNode as { name?: { value: string } }).name?.value ?? 'Unknown'}
  if (typeNode.kind === 'NonNullType') {return getTypeString((typeNode as { type: unknown }).type as { kind: string })}
  if (typeNode.kind === 'ListType') {return `[${getTypeString((typeNode as { type: unknown }).type as { kind: string })}]`}
  return 'Unknown'
}

export function parseSchemaFields(): SchemaFieldMap {
  const schemaMap: SchemaFieldMap = new Map()
  if (!fs.existsSync(FRONTEND_SCHEMA_FILE)) {return schemaMap}
  try {
    const content = fs.readFileSync(FRONTEND_SCHEMA_FILE, 'utf-8')
    const doc = parse(content)
    visit(doc, {
      ObjectTypeDefinition(node) {
        const typeName = node.name.value
        for (const field of node.fields ?? []) {
          schemaMap.set(`${typeName}.${field.name.value}`, {
            isRequired: isTypeRequired(field.type),
            type: getTypeString(field.type),
          })
        }
      },
      InterfaceTypeDefinition(node) {
        const typeName = node.name.value
        for (const field of node.fields ?? []) {
          schemaMap.set(`${typeName}.${field.name.value}`, {
            isRequired: isTypeRequired(field.type),
            type: getTypeString(field.type),
          })
        }
      },
    })
  } catch (e) {
    console.warn('parseSchemaFields error:', e)
  }
  return schemaMap
}

export function loadFragments(): Map<string, FragmentDefinition> {
  const map = new Map<string, FragmentDefinition>()
  const file = path.join(FRONTEND_GRAPHQL_DIR, 'queries.graphql')
  if (!fs.existsSync(file)) {return map}
  try {
    const content = fs.readFileSync(file, 'utf-8')
    const doc = parse(content)
    visit(doc, {
      FragmentDefinition(node) {
        map.set(node.name.value, {
          name: node.name.value,
          typeCondition: node.typeCondition.name.value,
          selectionSet: node.selectionSet,
        })
      },
    })
  } catch (e) {
    console.warn('loadFragments error:', e)
  }
  return map
}

function getFieldRequired(parentType: string, fieldName: string, schemaMap: SchemaFieldMap): boolean {
  return schemaMap.get(`${parentType}.${fieldName}`)?.isRequired ?? false
}

function inferNestedTypeName(parentType: string, fieldName: string, schemaMap: SchemaFieldMap): string {
  const t = schemaMap.get(`${parentType}.${fieldName}`)?.type ?? ''
  return t.replace(/[!\[\]]/g, '') || 'Unknown'
}

function inferTypeFromPath(
  path: string[],
  schemaMap: SchemaFieldMap,
  parentType: string,
  fieldName: string
): string {
  const t = schemaMap.get(`${parentType}.${fieldName}`)?.type
  if (t) {return t}
  const last = path[path.length - 1]
  if (last === 'id') {return 'ID'}
  if (last === 'value') {return 'Float'}
  if (last === 'currency') {return 'Currency'}
  if (last === 'timestamp') {return 'Int'}
  if (last === 'chain') {return 'Chain'}
  if (last === 'address') {return 'String'}
  if (last === 'symbol' || last === 'name') {return 'String'}
  if (last === 'decimals') {return 'Int'}
  if (last === 'hash' || last === 'account' || last === 'url' || last === 'ownerAddress') {return 'String'}
  if (last === 'liquidityNet' || last === 'price0' || last === 'price1' || last === 'token0Quantity' || last === 'token1Quantity') {return 'String'}
  if (last === 'token0Price' || last === 'token1Price' || last === 'feeTier' || last === 'token0Supply' || last === 'token1Supply') {return 'Float'}
  if (last === 'tick' || last === 'txCount' || last === 'endTimestamp' || last === 'startTimestamp') {return 'Int'}
  if (last === 'boostedApr' || last === 'distributedRewards' || last === 'totalRewardAllocation') {return last === 'boostedApr' ? 'Float' : 'String'}
  if (last === 'poolId' || last === 'protocolVersion' || last === 'type' || last === 'marketplace') {return 'String'}
  if (last === 'description') {return 'String'}
  if (last !== 'descriptionTranslations' && /^description[A-Za-z0-9]+$/.test(last)) {return 'String'}
  if (last === 'logoUrl' || last === 'safetyLevel') {return last === 'safetyLevel' ? 'SafetyLevel' : 'String'}
  if (last === 'attackTypes') {return '[ProtectionAttackType]'}
  if (last === 'result') {return 'ProtectionResult'}
  return 'Unknown'
}

function extractFromSelectionSet(
  selectionSet: SelectionSetNode | { selections?: readonly unknown[] } | undefined,
  parentPath: string[],
  fragments: Map<string, FragmentDefinition>,
  visited: Set<string>,
  schemaMap: SchemaFieldMap,
  parentType: string
): FieldPath[] {
  const out: FieldPath[] = []
  if (!selectionSet?.selections?.length) {return out}
  for (const sel of selectionSet.selections as readonly SelectionNode[]) {
    if (sel.kind === 'Field') {
      const fieldName = (sel as { alias?: { value: string }; name?: { value: string } }).alias?.value ?? (sel as { name?: { value: string } }).name?.value ?? ''
      const actualName = sel.name?.value ?? ''
      const path = [...parentPath, fieldName]
      const isRequired = getFieldRequired(parentType, actualName, schemaMap)
      const type = inferTypeFromPath(path, schemaMap, parentType, actualName)
      out.push({ path, type, isRequired })
      const nestedType = inferNestedTypeName(parentType, actualName, schemaMap)
      if (sel.selectionSet && !['ID', 'String', 'Int', 'Float', 'Boolean'].includes(nestedType)) {
        out.push(...extractFromSelectionSet(sel.selectionSet, path, fragments, visited, schemaMap, nestedType))
      }
    } else if (sel.kind === 'FragmentSpread') {
      const name = (sel as { name: { value: string } }).name?.value
      if (!name || visited.has(name)) {continue}
      const frag = fragments.get(name)
      if (frag?.selectionSet) {
        visited.add(name)
        out.push(...extractFromSelectionSet(frag.selectionSet, parentPath, fragments, visited, schemaMap, frag.typeCondition))
        visited.delete(name)
      }
    } else if (sel.kind === 'InlineFragment') {
      const typeCond = (sel as { typeCondition?: { name: { value: string } } }).typeCondition?.name?.value ?? parentType
      const ss = (sel as { selectionSet?: SelectionSetNode }).selectionSet
      if (ss) {out.push(...extractFromSelectionSet(ss, parentPath, fragments, visited, schemaMap, typeCond))}
    }
  }
  return out
}

function inferQueryReturnType(queryName: string, firstField?: string): string {
  if (firstField === 'token' || firstField === 'tokens') {return 'Token'}
  if (firstField === 'tokenProjects') {return 'TokenProject'}
  if (firstField === 'portfolios') {return 'Portfolio'}
  if (firstField === 'v2Pair') {return 'V2Pair'}
  if (firstField === 'v3Pool' || firstField === 'v4Pool') {return firstField === 'v3Pool' ? 'V3Pool' : 'V4Pool'}
  if (firstField === 'searchTokens' || firstField === 'topTokens') {return 'Token'}
  if (queryName.toLowerCase().includes('token')) {return 'Token'}
  if (queryName.toLowerCase().includes('pool') || queryName.toLowerCase().includes('pair')) {return 'V3Pool'}
  if (queryName.toLowerCase().includes('portfolio')) {return 'Portfolio'}
  return 'Query'
}

function getFirstQueryField(selectionSet: SelectionSetNode | undefined): string | undefined {
  if (!selectionSet?.selections?.length) {return undefined}
  const first = selectionSet.selections[0] as { kind: string; name?: { value: string } }
  if (first?.kind === 'Field' && first.name) {return first.name.value}
  return undefined
}

export function isFieldForDifferentDataSource(
  fieldPath: string[],
  dataSourceType: 'token' | 'pool' | 'portfolio'
): boolean {
  const first = fieldPath[0]
  const str = fieldPath.join('.')
  if (dataSourceType === 'token') {
    return (
      first === 'portfolios' ||
      first === 'v2Pair' ||
      first === 'v3Pool' ||
      first === 'v4Pool' ||
      first === 'v2Transactions' ||
      first === 'v3Transactions' ||
      first === 'v4Transactions' ||
      first === 'denominatedValue' ||
      first === 'tokenProjectMarket' ||
      first === 'tokenProjects' ||
      first === 'nftCollections' ||
      first === 'nftAssets' ||
      first === 'eth' ||
      first === 'searchTokens' ||
      first === 'topTokens' ||
      first === 'quantity' ||
      first === 'tokenStandard' ||
      first === 'asset' ||
      first === 'sender' ||
      first === 'recipient' ||
      first === 'direction' ||
      first === 'transactedValue' ||
      first === 'isHidden' ||
      first === 'approvedAddress' ||
      first === 'nftStandard' ||
      first === 'nftApprovedForAll' ||
      str.startsWith('tokenBalances.') ||
      str.startsWith('nftBalances.') ||
      str.startsWith('ownedAsset.') ||
      str.startsWith('collection.')
    )
  }
  if (dataSourceType === 'portfolio') {
    return (
      first === 'token' ||
      first === 'tokens' ||
      first === 'v2Pair' ||
      first === 'v3Pool' ||
      first === 'v4Pool' ||
      first === 'tokenProjects' ||
      first === 'nftCollections' ||
      first === 'nftAssets' ||
      first === 'eth' ||
      first === 'searchTokens' ||
      first === 'topTokens' ||
      first === 'sender' ||
      first === 'recipient' ||
      first === 'direction' ||
      first === 'transactedValue' ||
      first === 'approvedAddress' ||
      first === 'nftBalances' ||
      str.startsWith('nftBalances.') ||
      first === 'assetActivities' ||
      str.startsWith('assetActivities.') ||
      (first === 'portfolios' && fieldPath.length === 1)
    )
  }
  if (dataSourceType === 'pool') {
    return (
      first === 'portfolios' ||
      first === 'denominatedValue' ||
      first === 'tokenProjectMarket' ||
      first === 'tokenProjects' ||
      first === 'nftCollections' ||
      first === 'nftAssets' ||
      first === 'eth' ||
      first === 'searchTokens' ||
      first === 'topTokens' ||
      str.includes('.project.markets') ||
      str.includes('.markets')
    )
  }
  return false
}

export function isResolverGeneratedField(fieldPath: string[]): boolean {
  const str = fieldPath.join('.')
  return (
    str.includes('project.markets') ||
    str.includes('tokenProjectMarket') ||
    str.includes('tokensTotalDenominatedValue')
  )
}

export function parseGraphQLFile(
  filePath: string,
  schemaMap: SchemaFieldMap,
  preloadedFragments?: Map<string, FragmentDefinition>
): { queries: Array<{ name: string; fields: FieldPath[] }>; fragments: Array<{ name: string; fields: FieldPath[] }> } {
  const queries: Array<{ name: string; fields: FieldPath[] }> = []
  const fragments: Array<{ name: string; fields: FieldPath[] }> = []
  if (!fs.existsSync(filePath)) {return { queries, fragments }}
  try {
    const content = fs.readFileSync(filePath, 'utf-8')
    const doc = parse(content)
    const allFragments = preloadedFragments ?? loadFragments()
    const fileFragments = new Map<string, FragmentDefinition>()
    visit(doc, {
      FragmentDefinition(node) {
        fileFragments.set(node.name.value, {
          name: node.name.value,
          typeCondition: node.typeCondition.name.value,
          selectionSet: node.selectionSet,
        })
      },
    })
    const merged = new Map([...allFragments, ...fileFragments])
    visit(doc, {
      OperationDefinition(node) {
        if (node.operation === 'query' && node.selectionSet) {
          const name = node.name?.value ?? 'Anonymous'
          const first = getFirstQueryField(node.selectionSet)
          const returnType = inferQueryReturnType(name, first)
          const fields = extractFromSelectionSet(node.selectionSet, [], merged, new Set(), schemaMap, returnType)
          queries.push({ name, fields })
        }
      },
      FragmentDefinition(node) {
        if (node.selectionSet) {
          const fields = extractFromSelectionSet(node.selectionSet, [], merged, new Set(), schemaMap, node.typeCondition.name.value)
          fragments.push({ name: node.name.value, fields })
        }
      },
    })
  } catch (e) {
    console.warn('parseGraphQLFile error:', filePath, e)
  }
  return { queries, fragments }
}

/** Rest 数据源可识别的查询根字段 */
const REST_QUERY_ROOTS = [
  'token',
  'tokenProjects',
  'nftAssets',
  'nftCollections',
  'nftBalances',
  'nftActivity',
  'nftRoute',
  'topCollections',
  'v2Pair',
  'v3Pool',
  'v4Pool',
  'v2Transactions',
  'v3Transactions',
  'v4Transactions',
  'v3PoolsForTokenPair',
  'v2DailyProtocolTvl',
  'v2HistoricalProtocolVolume',
  'v3DailyProtocolTvl',
  'v3HistoricalProtocolVolume',
  'convert',
  'historicalProtocolVolume',
  'isV3SubgraphStale',
] as const

/** 返回数组的 Rest 查询根（用于生成 T[] 类型） */
export const REST_ARRAY_ROOTS = new Set(['v2Transactions', 'v3Transactions', 'v4Transactions'])

export function scanGraphQLFiles(dir: string, list: string[] = []): string[] {
  if (!fs.existsSync(dir)) {return list}
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const e of entries) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {scanGraphQLFiles(p, list)}
    else if (e.isFile() && e.name.endsWith('.graphql')) {list.push(p)}
  }
  return list
}

export interface ExtractedDataSourceFields {
  token: Map<string, FieldPath>
  pool: Map<string, FieldPath>
  portfolio: Map<string, FieldPath>
  rest: Map<string, FieldPath>
}

export function extractAllDataSourceFields(): ExtractedDataSourceFields {
  const schemaMap = parseSchemaFields()
  const files: string[] = []
  scanGraphQLFiles(path.join(FRONTEND_GRAPHQL_DIR, 'web'), files)
  const queriesFile = path.join(FRONTEND_GRAPHQL_DIR, 'queries.graphql')
  if (fs.existsSync(queriesFile)) {files.push(queriesFile)}
  files.sort()

  const allQueries: Array<{ name: string; fields: FieldPath[] }> = []
  const allFragments: Array<{ name: string; fields: FieldPath[] }> = []
  const globalFragments = loadFragments()
  for (const f of files) {
    const { queries, fragments } = parseGraphQLFile(f, schemaMap, globalFragments)
    allQueries.push(...queries)
    allFragments.push(...fragments)
  }

  const tokenMap = new Map<string, FieldPath>()
  const poolMap = new Map<string, FieldPath>()
  const portfolioMap = new Map<string, FieldPath>()
  const restMap = new Map<string, FieldPath>()

  function normalizeTokenPath(pathSegments: string[]): string[] | null {
    const first = pathSegments[0]
    if (first === 'token' || first === 'tokens') {return pathSegments.slice(1)}
    if (first === 'searchTokens' || first === 'topTokens') {
      if (pathSegments[1] === 'edges' && pathSegments[2] === 'node') {return pathSegments.slice(3)}
      return pathSegments.slice(1)
    }
    return pathSegments
  }

  function addToken(f: FieldPath) {
    if (isFieldForDifferentDataSource(f.path, 'token') || isResolverGeneratedField(f.path)) {return}
    const p = normalizeTokenPath(f.path)
    if (!p?.length) {return}
    if (isFieldForDifferentDataSource(p, 'token')) {return}
    const key = p.join('.')
    if (!tokenMap.has(key) || f.isRequired) {tokenMap.set(key, { path: p, type: f.type, isRequired: f.isRequired })}
  }

  function addPool(f: FieldPath) {
    const i = f.path.findIndex((x) => x === 'v2Pair' || x === 'v3Pool' || x === 'v4Pool')
    if (i < 0) {return}
    const p = f.path.slice(i + 1)
    if (!p.length || isFieldForDifferentDataSource(p, 'pool') || isResolverGeneratedField(p)) {return}
    const key = p.join('.')
    if (!poolMap.has(key) || f.isRequired) {poolMap.set(key, { path: p, type: f.type, isRequired: f.isRequired })}
  }

  function addPortfolio(f: FieldPath) {
    const i = f.path.findIndex((x) => x === 'portfolios')
    if (i < 0) {return}
    const p = f.path.slice(i + 1)
    if (!p.length || isFieldForDifferentDataSource(p, 'portfolio') || isResolverGeneratedField(p)) {return}
    if (p[0] === 'nftBalances' || p[0] === 'assetActivities') {return}
    const key = p.join('.')
    if (!portfolioMap.has(key) || f.isRequired) {portfolioMap.set(key, { path: p, type: f.type, isRequired: f.isRequired })}
  }

  /** 对称化 token0/token1：确保两者拥有相同路径集合，便于接口去重 */
  function symmetrizeTokenPairPaths(map: Map<string, FieldPath>) {
    const toAdd: Array<{ key: string; fp: FieldPath }> = []
    for (const [key, fp] of map) {
      const i0 = fp.path.indexOf('token0')
      const i1 = fp.path.indexOf('token1')
      if (i0 >= 0) {
        const symPath = fp.path.map((s) => (s === 'token0' ? 'token1' : s))
        const symKey = symPath.join('.')
        if (!map.has(symKey) || fp.isRequired) {toAdd.push({ key: symKey, fp: { path: symPath, type: fp.type, isRequired: fp.isRequired } })}
      } else if (i1 >= 0) {
        const symPath = fp.path.map((s) => (s === 'token1' ? 'token0' : s))
        const symKey = symPath.join('.')
        if (!map.has(symKey) || fp.isRequired) {toAdd.push({ key: symKey, fp: { path: symPath, type: fp.type, isRequired: fp.isRequired } })}
      }
    }
    for (const { key, fp } of toAdd) {map.set(key, fp)}
  }

  function addRest(f: FieldPath) {
    const first = f.path[0]
    if (!REST_QUERY_ROOTS.includes(first as (typeof REST_QUERY_ROOTS)[number])) {return}
    if (first === 'token' || first === 'tokens' || first === 'portfolios') {return}
    if (first === 'v2Pair' || first === 'v3Pool' || first === 'v4Pool') {
      const idx = f.path.findIndex((x) => x === 'v2Pair' || x === 'v3Pool' || x === 'v4Pool')
      if (idx < 0) {return}
      const p = f.path.slice(idx)
      if (p.length <= 1) {return}
      const key = p.join('.')
      if (!restMap.has(key)) {restMap.set(key, { path: p, type: f.type, isRequired: f.isRequired })}
      return
    }
    const key = f.path.join('.')
    if (!restMap.has(key) || f.isRequired) {restMap.set(key, { path: f.path, type: f.type, isRequired: f.isRequired })}
  }

  const TOKEN_QUERY_NAMES = ['Token', 'Search', 'TopTokens']
  const POOL_QUERY_NAMES = ['Pool', 'Pair', 'V3', 'V4', 'V2', 'allV3', 'allV4', 'feeTier']
  const PORTFOLIO_QUERY_NAMES = ['Portfolio', 'Nfts', 'RecentTokenTransfers']
  const POOL_ROOT_FIELDS = ['v3Pool', 'v4Pool', 'v2Pair'] as const

  for (const q of allQueries) {
    const isToken =
      TOKEN_QUERY_NAMES.some((n) => q.name.includes(n)) ||
      q.fields.some((f) => (f.path[0] === 'token' || f.path[0] === 'tokens') && !isFieldForDifferentDataSource(f.path, 'token'))
    const isPool = POOL_QUERY_NAMES.some((n) => q.name.includes(n)) || q.fields.some((f) => POOL_ROOT_FIELDS.includes(f.path[0] as (typeof POOL_ROOT_FIELDS)[number]))
    const isPortfolio = PORTFOLIO_QUERY_NAMES.some((n) => q.name.includes(n)) || q.fields.some((f) => f.path[0] === 'portfolios')

    for (const f of q.fields) {
      if (isToken) {addToken(f)}
      if (isPool) {addPool(f)}
      if (isPortfolio) {addPortfolio(f)}
      addRest(f)
    }
  }

  for (const frag of allFragments) {
    if (frag.name.includes('Token') && !frag.name.includes('Nft') && !frag.name.includes('TokenBalance') && !frag.name.includes('TokenTransfer')) {
      for (const f of frag.fields) {
        if (!isFieldForDifferentDataSource(f.path, 'token')) {addToken({ ...f, path: f.path[0] === 'token' && f.path.length > 1 ? f.path.slice(1) : f.path })}
      }
    }
  }

  symmetrizeTokenPairPaths(poolMap)
  symmetrizeTokenPairPaths(restMap)

  return { token: tokenMap, pool: poolMap, portfolio: portfolioMap, rest: restMap }
}
