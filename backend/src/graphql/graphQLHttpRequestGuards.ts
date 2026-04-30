/**
 * GraphQL HTTP 解析层防护（Express body 已 json 解析之后、executeHTTPGraphQLRequest 之前）
 *
 * - variables 必须为对象映射（或缺省/ null 视为 {}），禁止数组、原始类型误传
 * - 可选：字符串 variables 尝试 JSON.parse（兼容少数客户端）
 * - 限制 JSON 体积、variables 树深度与键总数，降低滥用与序列化炸弹风险
 *
 * 环境变量（均有安全默认值）：
 * - GRAPHQL_MAX_BODY_BYTES（默认 1048576 = 1MiB）
 * - GRAPHQL_MAX_VARIABLES_DEPTH（默认 14）
 * - GRAPHQL_MAX_VARIABLES_KEYS（默认 4000）
 */

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw == null || raw.trim() === '') {return fallback}
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export function getGraphQLMaxBodyBytes(): number {
  return parsePositiveInt(process.env.GRAPHQL_MAX_BODY_BYTES, 1048576)
}

export function getGraphQLMaxVariablesDepth(): number {
  return parsePositiveInt(process.env.GRAPHQL_MAX_VARIABLES_DEPTH, 14)
}

export function getGraphQLMaxVariablesKeys(): number {
  return parsePositiveInt(process.env.GRAPHQL_MAX_VARIABLES_KEYS, 4000)
}

/** UTF-8 字节长度（用于与 Content-Length 语义一致的粗粒度上限） */
export function estimateJsonUtf8Bytes(value: unknown): number {
  try {
    return Buffer.byteLength(JSON.stringify(value), 'utf8')
  } catch {
    return Number.POSITIVE_INFINITY
  }
}

function countDepthAndKeys(value: unknown, depth: number, maxDepth: number): { maxDepthSeen: number; keyCount: number; tooDeep: boolean } {
  if (depth > maxDepth) {
    return { maxDepthSeen: depth, keyCount: 0, tooDeep: true }
  }
  if (value === null || typeof value !== 'object') {
    return { maxDepthSeen: depth, keyCount: 0, tooDeep: false }
  }
  if (Array.isArray(value)) {
    let maxD = depth
    let keys = 0
    let tooDeep = false
    for (const item of value) {
      const r = countDepthAndKeys(item, depth + 1, maxDepth)
      maxD = Math.max(maxD, r.maxDepthSeen)
      keys += r.keyCount
      if (r.tooDeep) {tooDeep = true}
    }
    return { maxDepthSeen: maxD, keyCount: keys, tooDeep }
  }
  const obj = value as Record<string, unknown>
  const ownKeys = Object.keys(obj)
  let maxD = depth
  let keys = ownKeys.length
  let tooDeep = false
  for (const k of ownKeys) {
    const r = countDepthAndKeys(obj[k], depth + 1, maxDepth)
    maxD = Math.max(maxD, r.maxDepthSeen)
    keys += r.keyCount
    if (r.tooDeep) {tooDeep = true}
  }
  return { maxDepthSeen: maxD, keyCount: keys, tooDeep }
}

export type GraphQLGuardFailure = {
  ok: false
  message: string
  extensionsCode: string
}

export type GraphQLGuardSuccess = {
  ok: true
  body: Record<string, unknown>
}

/**
 * 规范化并校验 GraphQL POST body（query / operationName / variables）。
 * 成功时返回新 body 引用（variables 已规范为 plain object）。
 */
export function validateAndNormalizeGraphQLHttpBody(body: Record<string, unknown>): GraphQLGuardSuccess | GraphQLGuardFailure {
  const maxBytes = getGraphQLMaxBodyBytes()
  const maxVarDepth = getGraphQLMaxVariablesDepth()
  const maxVarKeys = getGraphQLMaxVariablesKeys()

  const size = estimateJsonUtf8Bytes(body)
  if (size > maxBytes) {
    return {
      ok: false,
      message: `Request body exceeds maximum size (${maxBytes} bytes)`,
      extensionsCode: 'BAD_REQUEST',
    }
  }

  if (body.query != null && typeof body.query !== 'string') {
    return {
      ok: false,
      message: 'GraphQL "query" must be a string when provided',
      extensionsCode: 'BAD_REQUEST',
    }
  }

  if (body.operationName != null && typeof body.operationName !== 'string') {
    return {
      ok: false,
      message: 'GraphQL "operationName" must be a string when provided',
      extensionsCode: 'BAD_REQUEST',
    }
  }

  const rawVars = body.variables
  let variables: Record<string, unknown> = {}

  if (rawVars === undefined || rawVars === null) {
    variables = {}
  } else if (typeof rawVars === 'string') {
    try {
      const parsed = JSON.parse(rawVars) as unknown
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ok: false,
          message: 'GraphQL "variables" JSON string must decode to an object',
          extensionsCode: 'BAD_REQUEST',
        }
      }
      variables = parsed as Record<string, unknown>
    } catch {
      return {
        ok: false,
        message: 'GraphQL "variables" string is not valid JSON',
        extensionsCode: 'BAD_REQUEST',
      }
    }
  } else if (Array.isArray(rawVars)) {
    return {
      ok: false,
      message: 'GraphQL "variables" must be a JSON object, not an array',
      extensionsCode: 'BAD_REQUEST',
    }
  } else if (typeof rawVars === 'object') {
    variables = rawVars as Record<string, unknown>
  } else {
    return {
      ok: false,
      message: 'GraphQL "variables" must be an object or null',
      extensionsCode: 'BAD_REQUEST',
    }
  }

  const { keyCount, tooDeep } = countDepthAndKeys(variables, 0, maxVarDepth)
  if (tooDeep) {
    return {
      ok: false,
      message: `GraphQL variables exceed maximum nesting depth (${maxVarDepth})`,
      extensionsCode: 'BAD_REQUEST',
    }
  }
  if (keyCount > maxVarKeys) {
    return {
      ok: false,
      message: `GraphQL variables contain too many keys (max ${maxVarKeys})`,
      extensionsCode: 'BAD_REQUEST',
    }
  }

  const nextBody = { ...body, variables }
  const afterSize = estimateJsonUtf8Bytes(nextBody)
  if (afterSize > maxBytes) {
    return {
      ok: false,
      message: `Request body exceeds maximum size after normalizing variables (${maxBytes} bytes)`,
      extensionsCode: 'BAD_REQUEST',
    }
  }

  return { ok: true, body: nextBody }
}
