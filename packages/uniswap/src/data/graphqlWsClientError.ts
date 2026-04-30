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

/**
 * 将 graphql-ws / 底层 WebSocket 传入的任意 `error` 规范为结构化对象（仅普通字段，无不可枚举依赖）。
 */
export function normalizeGraphqlWsSubscribeError(raw: unknown): GraphqlWsClientErrorInfo {
  const objectTag = Object.prototype.toString.call(raw)

  if (raw instanceof Error) {
    const message = raw.message || raw.name || 'Error'
    return {
      kind: 'error',
      message,
      httpStatus: parseHttpStatusFromMessage(message),
      objectTag,
    }
  }

  if (raw !== null && typeof raw === 'object') {
    const o = raw as Record<string, unknown>
    const codeRaw = 'code' in o ? o.code : undefined
    const wsCloseCode = typeof codeRaw === 'number' && Number.isFinite(codeRaw) ? codeRaw : undefined

    const reasonRaw = 'reason' in o ? o.reason : undefined
    const reason = typeof reasonRaw === 'string' ? reasonRaw : ''

    const msgRaw = 'message' in o ? o.message : undefined
    const msgFromMessage = typeof msgRaw === 'string' && msgRaw.length > 0 ? msgRaw : ''

    const typeRaw = 'type' in o ? o.type : undefined
    const typeStr = typeof typeRaw === 'string' ? typeRaw : ''

    let message =
      msgFromMessage ||
      reason ||
      (wsCloseCode !== undefined ? `WebSocket closed (code ${wsCloseCode})` : '') ||
      (typeStr ? `Event: ${typeStr}` : '')

    if (!message) {
      message =
        objectTag === '[object Object]'
          ? 'WebSocket or transport error (no message; see objectTag / wsCloseCode)'
          : `Non-Error failure (${objectTag})`
    }

    const httpStatus = parseHttpStatusFromMessage(message)

    let kind: GraphqlWsClientErrorInfo['kind'] = 'unknown'
    if (objectTag === '[object CloseEvent]' || (wsCloseCode !== undefined && 'reason' in o)) {
      kind = 'close'
    } else if (objectTag === '[object ErrorEvent]' || (typeStr === 'error' && msgFromMessage)) {
      kind = 'event'
    } else if (wsCloseCode !== undefined || reason) {
      kind = 'close'
    }

    return {
      kind,
      message,
      httpStatus,
      wsCloseCode,
      objectTag,
    }
  }

  return {
    kind: 'unknown',
    message: raw === undefined || raw === null ? String(raw) : String(raw),
    objectTag,
  }
}
