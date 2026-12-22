import type { Eoa7702GateResponse } from './eoa7702Gate.js'

/** Where a paymaster request stopped; every stage before `GATE` runs before any reservation or signature. */
export type PaymasterRequestStage = 'READ_BODY' | 'PARSE_JSON' | 'VALIDATE_PARAMS' | 'GATE'

const STAGE_CODES: Record<PaymasterRequestStage, { rpcCode: number; code: string }> = {
  READ_BODY: { rpcCode: -32700, code: 'REQUEST_BODY_UNREADABLE' },
  PARSE_JSON: { rpcCode: -32700, code: 'REQUEST_JSON_INVALID' },
  VALIDATE_PARAMS: { rpcCode: -32600, code: 'REQUEST_INVALID' },
  GATE: { rpcCode: -32603, code: 'GATE_INTERNAL_ERROR' },
}

const MAX_SUMMARY = 160

/**
 * One line of an error message with nothing that could carry request content or credentials:
 * everything from the first quote on (JSON.parse echoes the input, which itself contains quotes),
 * URLs, hex blobs of 20+ bytes, long base64/base64url runs (plan tokens, keys) and long numbers.
 */
export function redactErrorSummary(message: string): string {
  const firstLine = message.split(/\r?\n/, 1)[0] ?? ''
  return firstLine
    .replace(/["'`][\s\S]*$/, '<quoted>')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '<url>')
    .replace(/0x[0-9a-fA-F]{40,}/g, '<hex>')
    .replace(/[0-9a-fA-F]{32,}/g, '<hex>')
    .replace(/[A-Za-z0-9+/_-]{24,}={0,2}/g, '<redacted>')
    .replace(/\d{13,}/g, '<number>')
    .slice(0, MAX_SUMMARY)
}

/** Error class, Node error code and a redacted one-line summary; never the stack or attached data. */
export function describeRequestError(error: unknown): { errorName: string; errorCode: string | null; summary: string } {
  if (!(error instanceof Error)) return { errorName: typeof error, errorCode: null, summary: '' }
  const code: unknown = Reflect.get(error, 'code')
  return {
    errorName: /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(error.name) ? error.name : 'Error',
    errorCode: typeof code === 'string' && /^[A-Z][A-Z0-9_]{1,63}$/.test(code) ? code : null,
    summary: redactErrorSummary(error.message),
  }
}

function methodOf(rpc: unknown): string {
  if (typeof rpc !== 'object' || rpc === null || !('method' in rpc)) return 'unknown'
  return typeof rpc.method === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(rpc.method) ? rpc.method : 'invalid'
}

function idOf(rpc: unknown): string | number | null {
  if (typeof rpc !== 'object' || rpc === null || !('id' in rpc)) return null
  return typeof rpc.id === 'string' || typeof rpc.id === 'number' ? rpc.id : null
}

function isRpcRequest(rpc: unknown): boolean {
  return typeof rpc === 'object' && rpc !== null && !Array.isArray(rpc) && 'method' in rpc && typeof rpc.method === 'string' && 'params' in rpc && Array.isArray(rpc.params)
}

export interface PaymasterEndpointDeps {
  gate: (rpc: unknown) => Promise<Eoa7702GateResponse>
  /**
   * Runs after validation and before the gate (request summary, dry-run refusal, read-only final
   * diagnostics). A returned response is sent instead of calling the gate; a throw is reported at
   * VALIDATE_PARAMS and the gate is not called.
   */
  beforeGate?: (rpc: unknown, method: string, requestId: string) => Promise<Eoa7702GateResponse | undefined>
  newRequestId: () => string
  log: (event: Record<string, unknown>) => void
}

/**
 * The ERC-7677 paymaster endpoint around the gate. Each request gets an id; a failure is logged with
 * its stage, the method only when the body parsed (otherwise `unknown`), and a redacted error
 * description. The raw body, signatures, the context (planToken) and URLs are never logged.
 */
export async function handlePaymasterRequest(deps: PaymasterEndpointDeps, readBody: () => Promise<string>): Promise<Eoa7702GateResponse> {
  const requestId = deps.newRequestId()
  let method = 'unknown'
  let id: string | number | null = null
  const fail = (stage: PaymasterRequestStage, error: unknown): Eoa7702GateResponse => {
    const { rpcCode, code } = STAGE_CODES[stage]
    deps.log({ event: 'level3-eoa7702-paymaster-request-failed', requestId, stage, method, code, ...describeRequestError(error) })
    return { status: 400, body: { jsonrpc: '2.0', id, error: { code: rpcCode, message: code, data: { reason: code, requestId } } } }
  }

  let text: string
  try {
    text = await readBody()
  } catch (error) {
    return fail('READ_BODY', error)
  }
  let rpc: unknown
  try {
    rpc = JSON.parse(text)
  } catch (error) {
    return fail('PARSE_JSON', error)
  }
  method = methodOf(rpc)
  id = idOf(rpc)
  if (!isRpcRequest(rpc) || method === 'invalid') return fail('VALIDATE_PARAMS', new Error('JSON-RPC request with a method and a params array required'))
  try {
    const early = await deps.beforeGate?.(rpc, method, requestId)
    if (early !== undefined) return early
  } catch (error) {
    return fail('VALIDATE_PARAMS', error)
  }
  let reply: Eoa7702GateResponse
  try {
    reply = await deps.gate(rpc)
  } catch (error) {
    return fail('GATE', error)
  }
  const outcome = describeReply(reply)
  deps.log({ event: 'level3-eoa7702-paymaster-response', requestId, method, status: reply.status, ...outcome })
  return reply
}

function describeReply(reply: Eoa7702GateResponse): { outcome: 'result' | 'error'; errorMessage?: string } {
  const body = reply.body
  if (typeof body === 'object' && body !== null && 'result' in body) return { outcome: 'result' }
  const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'object' && body.error !== null && 'message' in body.error ? body.error.message : null
  return typeof message === 'string' && /^[A-Za-z][A-Za-z0-9_: -]{0,95}$/.test(message) ? { outcome: 'error', errorMessage: message } : { outcome: 'error' }
}

/** Reads a request body as UTF-8 text, refusing more than `limit` bytes. */
export async function readRequestText(chunks: AsyncIterable<unknown>, limit = 1_000_000): Promise<string> {
  const parts: Buffer[] = []
  let size = 0
  for await (const chunk of chunks) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))
    size += buffer.length
    if (size > limit) throw new Error('BODY_TOO_LARGE')
    parts.push(buffer)
  }
  return Buffer.concat(parts).toString('utf8')
}
