/**
 * graphql-ws `createClient` / `subscribe` 的 `error` 回调可能收到：
 * - `Error`（如 `Unexpected server response: 404`）
 * - `CloseEvent` / `ErrorEvent`（浏览器：部分字段在原型上，`JSON.stringify` 得 `{}`）
 * - 其它 DOM Event 或空对象
 *
 * 统一为**可枚举、可 JSON 序列化**的结构，供 `on.error`、Apollo 链路与测试断言使用。
 */

export type GraphqlWsClientErrorInfo = {
  /** 粗分类 */
  kind: 'error' | 'close' | 'event' | 'unknown'
  /** 人类可读摘要（非空） */
  message: string
  /** 从 `Unexpected server response: NNN` 解析的 HTTP 状态（若有） */
  httpStatus?: number
  /** WebSocket 关闭码（若有） */
  wsCloseCode?: number
  /** `Object.prototype.toString.call(raw)`，便于区分 CloseEvent / ErrorEvent 等 */
  objectTag: string
}

function parseHttpStatusFromMessage(message: string): number | undefined {
  const m = message.match(/Unexpected server response:\s*(\d{3})\b/i)
  return m ? Number(m[1]) : undefined
}

function errorInstanceToInfo(raw: Error, objectTag: string): GraphqlWsClientErrorInfo {
  const message = raw.message || raw.name || 'Error'
  return {
    kind: 'error',
    message,
    httpStatus: parseHttpStatusFromMessage(message),
    objectTag,
  }
}

function readOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

function readOptionalString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function classifyNonErrorObjectKind(
  objectTag: string,
  o: Record<string, unknown>,
  wsCloseCode: number | undefined,
  reason: string,
  msgFromMessage: string,
  typeStr: string,
): GraphqlWsClientErrorInfo['kind'] {
  if (objectTag === '[object CloseEvent]' || (wsCloseCode !== undefined && 'reason' in o)) {
    return 'close'
  }
  if (objectTag === '[object ErrorEvent]' || (typeStr === 'error' && msgFromMessage !== '')) {
    return 'event'
  }
  if (wsCloseCode !== undefined || reason !== '') {
    return 'close'
  }
  return 'unknown'
}

function buildMessageFromObjectFields(
  objectTag: string,
  msgFromMessage: string,
  reason: string,
  wsCloseCode: number | undefined,
  typeStr: string,
): string {
  const message =
    msgFromMessage ||
    reason ||
    (wsCloseCode !== undefined ? `WebSocket closed (code ${wsCloseCode})` : '') ||
    (typeStr ? `Event: ${typeStr}` : '')

  if (message) {
    return message
  }
  return objectTag === '[object Object]'
    ? 'WebSocket or transport error (no message; see objectTag / wsCloseCode)'
    : `Non-Error failure (${objectTag})`
}

function nonErrorObjectToInfo(
  raw: Record<string, unknown>,
  objectTag: string,
): GraphqlWsClientErrorInfo {
  const codeRaw = 'code' in raw ? raw.code : undefined
  const wsCloseCode = readOptionalNumber(codeRaw)

  const reasonRaw = 'reason' in raw ? raw.reason : undefined
  const reason = readOptionalString(reasonRaw)

  const msgRaw = 'message' in raw ? raw.message : undefined
  const msgFromMessage = readOptionalString(msgRaw)

  const typeRaw = 'type' in raw ? raw.type : undefined
  const typeStr = readOptionalString(typeRaw)

  const message = buildMessageFromObjectFields(
    objectTag,
    msgFromMessage,
    reason,
    wsCloseCode,
    typeStr,
  )
  const httpStatus = parseHttpStatusFromMessage(message)
  const kind = classifyNonErrorObjectKind(
    objectTag,
    raw,
    wsCloseCode,
    reason,
    msgFromMessage,
    typeStr,
  )

  return {
    kind,
    message,
    httpStatus,
    wsCloseCode,
    objectTag,
  }
}

/**
 * 将 graphql-ws / 底层 WebSocket 传入的任意 `error` 规范为结构化对象（仅普通字段，无不可枚举依赖）。
 */
export function normalizeGraphqlWsSubscribeError(raw: unknown): GraphqlWsClientErrorInfo {
  const objectTag = Object.prototype.toString.call(raw)

  if (raw instanceof Error) {
    return errorInstanceToInfo(raw, objectTag)
  }

  if (raw !== null && typeof raw === 'object') {
    return nonErrorObjectToInfo(raw as Record<string, unknown>, objectTag)
  }

  return {
    kind: 'unknown',
    message: raw === undefined || raw === null ? String(raw) : String(raw),
    objectTag,
  }
}
