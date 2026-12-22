/**
 * Parse JSON from environment strings using the same safe path as request bodies:
 * {@link parseSafe} from `types/scalars` (RFC 8259 / `isJsonValue`), aligned with
 * `validateRequestBody.unwrapRequestBody` when `body` is a string (trim → parseSafe).
 *
 * Handles common `.env` shapes:
 * - Plain JSON: `{"a":1}` (after loader strips wrapping quotes)
 * - Double-encoded JSON string: the env value is a quoted JSON *string* whose content is another JSON text
 *
 * @see validateConnectRpc — message/query JSON; validateTradingApiResponse — POST body Zod path
 * @see connectRpcResponseJson — JSON shape for wire format (different concern: proto → JSON)
 */
import { isJsonValue, parseSafe, type JsonValue } from '../types/scalars.js'

export function parseEnvJsonPayload(raw: string | undefined | null): JsonValue | null {
  if (raw == null) {
    return null
  }
  const trimmed = String(raw).trim()
  if (trimmed === '') {
    return null
  }

  const direct = parseSafe(trimmed)
  if (direct !== null) {
    // Whole env value can be a JSON *string* whose text is another JSON document (e.g. "{\"a\":1}")
    if (typeof direct === 'string') {
      const inner = parseSafe(direct.trim())
      if (inner !== null) {
        return inner
      }
    } else {
      return direct
    }
  }

  // Fallback: quoted segment failed first parse as document; try JSON.parse → string → parseSafe
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      const inner = JSON.parse(trimmed) as unknown
      if (typeof inner === 'string') {
        return parseSafe(inner)
      }
      return isJsonValue(inner) ? inner : null
    } catch {
      return null
    }
  }

  return null
}
