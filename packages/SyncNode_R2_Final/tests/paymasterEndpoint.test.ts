import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import type { Eoa7702GateResponse } from '../src/level3/eoa7702/eoa7702Gate.js'
import {
  describeRequestError,
  handlePaymasterRequest,
  readRequestText,
  redactErrorSummary,
  type PaymasterEndpointDeps,
} from '../src/level3/eoa7702/paymasterEndpoint.js'

const PLAN_TOKEN = 'Qm9ndXNQbGFuVG9rZW5WYWx1ZUZvclRlc3RpbmdPbmx5'
const SIGNATURE = `0x${'ab'.repeat(65)}`
const RPC_URL = 'https://sepolia.infura.io/v3/0123456789abcdef0123456789abcdef'
const FINAL = JSON.stringify({
  jsonrpc: '2.0',
  id: 7,
  method: 'pm_getPaymasterData',
  params: [{ sender: '0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640', signature: SIGNATURE }, '0x0', '0xaa36a7', { planId: 'p', planToken: PLAN_TOKEN }],
})
const SECRETS = [PLAN_TOKEN, SIGNATURE.slice(2, 50), RPC_URL, '0123456789abcdef0123456789abcdef']

function setup(gateReply: () => Promise<Eoa7702GateResponse> = async () => ({ status: 200, body: { jsonrpc: '2.0', id: 7, result: { isFinal: true } } })) {
  const logs: Record<string, unknown>[] = []
  const gate = vi.fn(async (_rpc: unknown) => gateReply())
  const deps: PaymasterEndpointDeps = { gate, newRequestId: () => 'req-1', log: (event) => logs.push(event) }
  return { deps, gate, logs }
}

function expectNoSecrets(logs: Record<string, unknown>[], response: Eoa7702GateResponse) {
  const text = JSON.stringify(logs) + JSON.stringify(response.body)
  for (const secret of SECRETS) expect(text).not.toContain(secret)
}

describe('handlePaymasterRequest', () => {
  it('should report a body read failure with method unknown and never reach the gate', async () => {
    const { deps, gate, logs } = setup()
    const aborted = Object.assign(new Error('aborted'), { code: 'ECONNRESET' })
    const response = await handlePaymasterRequest(deps, async () => Promise.reject(aborted))
    expect(gate).not.toHaveBeenCalled()
    expect(response).toEqual({
      status: 400,
      body: { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'REQUEST_BODY_UNREADABLE', data: { reason: 'REQUEST_BODY_UNREADABLE', requestId: 'req-1' } } },
    })
    expect(logs).toEqual([
      {
        event: 'level3-eoa7702-paymaster-request-failed',
        requestId: 'req-1',
        stage: 'READ_BODY',
        method: 'unknown',
        code: 'REQUEST_BODY_UNREADABLE',
        errorName: 'Error',
        errorCode: 'ECONNRESET',
        summary: 'aborted',
      },
    ])
  })

  it('should report invalid JSON as PARSE_JSON with method unknown and without echoing the body', async () => {
    const { deps, gate, logs } = setup()
    const truncated = FINAL.slice(0, FINAL.indexOf(PLAN_TOKEN) + PLAN_TOKEN.length)
    const response = await handlePaymasterRequest(deps, async () => truncated)
    expect(gate).not.toHaveBeenCalled()
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ requestId: 'req-1', stage: 'PARSE_JSON', method: 'unknown', code: 'REQUEST_JSON_INVALID', errorName: 'SyntaxError' })
    expect(response.body).toMatchObject({ error: { message: 'REQUEST_JSON_INVALID', data: { requestId: 'req-1' } } })
    expect(JSON.stringify(logs)).not.toContain('pm_getPaymasterData')
    expectNoSecrets(logs, response)
  })

  it.each<[string, string, string]>([
    ['a JSON value that is not a request', '[1,2]', 'unknown'],
    ['a request without params', '{"jsonrpc":"2.0","id":1,"method":"pm_getPaymasterData"}', 'pm_getPaymasterData'],
    ['a method that is not a plain name', '{"jsonrpc":"2.0","id":1,"method":"x y","params":[]}', 'invalid'],
  ])('should refuse %s at VALIDATE_PARAMS without calling the gate', async (_name, text, method) => {
    const { deps, gate, logs } = setup()
    const response = await handlePaymasterRequest(deps, async () => text)
    expect(gate).not.toHaveBeenCalled()
    expect(logs[0]).toMatchObject({ stage: 'VALIDATE_PARAMS', method, code: 'REQUEST_INVALID' })
    expect(response.status).toBe(400)
  })

  it('should not call the gate when the pre-gate step throws', async () => {
    const { deps, gate, logs } = setup()
    const response = await handlePaymasterRequest(
      { ...deps, beforeGate: async () => Promise.reject(new Error(`diagnostics failed for ${PLAN_TOKEN}`)) },
      async () => FINAL,
    )
    expect(gate).not.toHaveBeenCalled()
    expect(logs[0]).toMatchObject({ stage: 'VALIDATE_PARAMS', method: 'pm_getPaymasterData', code: 'REQUEST_INVALID' })
    expectNoSecrets(logs, response)
  })

  it('should send the pre-gate response instead of calling the gate', async () => {
    const { deps, gate } = setup()
    const refused: Eoa7702GateResponse = { status: 200, body: { error: { message: 'HARNESS_DRY_RUN' } } }
    expect(await handlePaymasterRequest({ ...deps, beforeGate: async () => refused }, async () => FINAL)).toBe(refused)
    expect(gate).not.toHaveBeenCalled()
  })

  it('should contain a gate exception as GATE with a redacted summary', async () => {
    const { deps, logs } = setup(async () => Promise.reject(Object.assign(new Error(`HTTP request failed. URL: ${RPC_URL} body "${PLAN_TOKEN}"`), { name: 'HttpRequestError' })))
    const response = await handlePaymasterRequest(deps, async () => FINAL)
    expect(response.body).toMatchObject({ id: 7, error: { code: -32603, message: 'GATE_INTERNAL_ERROR' } })
    expect(logs[0]).toMatchObject({ stage: 'GATE', method: 'pm_getPaymasterData', errorName: 'HttpRequestError', summary: 'HTTP request failed. URL: <url> body <quoted>' })
    expectNoSecrets(logs, response)
  })

  it('should log the outcome of a gate reply with the request id and no request content', async () => {
    const { deps, gate, logs } = setup(async () => ({ status: 200, body: { jsonrpc: '2.0', id: 7, error: { code: -32602, message: 'PRE_VERIFICATION_GAS_TOO_HIGH' } } }))
    const response = await handlePaymasterRequest(deps, async () => FINAL)
    expect(gate).toHaveBeenCalledTimes(1)
    expect(logs).toEqual([
      { event: 'level3-eoa7702-paymaster-response', requestId: 'req-1', method: 'pm_getPaymasterData', status: 200, outcome: 'error', errorMessage: 'PRE_VERIFICATION_GAS_TOO_HIGH' },
    ])
    expectNoSecrets(logs, response)
  })
})

describe('redactErrorSummary', () => {
  it('should strip the input fragment JSON.parse echoes back', () => {
    let message = ''
    try {
      JSON.parse(`{"planToken":"${PLAN_TOKEN}"`)
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message.length).toBeGreaterThan(0)
    expect(redactErrorSummary(message)).not.toContain(PLAN_TOKEN)
  })

  it('should strip short request content quoted in a JSON.parse message', () => {
    let message = ''
    try {
      JSON.parse('{"sender": x}')
    } catch (error) {
      message = error instanceof Error ? error.message : ''
    }
    expect(message).toContain('sender')
    expect(redactErrorSummary(message)).not.toContain('sender')
  })

  it.each<[string, string, string]>([
    ['a URL with a key', `fetch ${RPC_URL} failed`, 'fetch <url> failed'],
    ['a signature', `bad ${SIGNATURE}`, 'bad <hex>'],
    ['a bare 32-byte key', `key ${'cd'.repeat(32)}`, 'key <hex>'],
    ['a plan token', `token ${PLAN_TOKEN}`, 'token <redacted>'],
    ['a second line', 'first\nsecond with secret', 'first'],
  ])('should redact %s', (_name, input, expected) => {
    expect(redactErrorSummary(input)).toBe(expected)
  })

  it('should cap the summary length', () => {
    expect(redactErrorSummary('word '.repeat(100)).length).toBe(160)
  })
})

describe('describeRequestError', () => {
  it('should not take a code that is not a plain constant or a non-Error value', () => {
    expect(describeRequestError(Object.assign(new Error('x'), { code: 'has space' }))).toEqual({ errorName: 'Error', errorCode: null, summary: 'x' })
    expect(describeRequestError('raw string with secret')).toEqual({ errorName: 'string', errorCode: null, summary: '' })
  })
})

describe('readRequestText', () => {
  it('should decode a multi-byte character split across chunks', async () => {
    const bytes = Buffer.from('{"a":"支付"}', 'utf8')
    expect(await readRequestText(Readable.from([bytes.subarray(0, 7), bytes.subarray(7)]))).toBe('{"a":"支付"}')
  })

  it('should refuse a body above the limit', async () => {
    await expect(readRequestText(Readable.from([Buffer.alloc(11)]), 10)).rejects.toThrow('BODY_TOO_LARGE')
  })

  it('should surface a stream error as a read failure', async () => {
    const stream = new Readable({ read() { this.destroy(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })) } })
    await expect(readRequestText(stream)).rejects.toMatchObject({ code: 'ECONNRESET' })
  })
})
