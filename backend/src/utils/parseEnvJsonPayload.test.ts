/**
 * parseEnvJsonPayload — 与 statsig STATSIG_EXPERIMENT_PRIVATE_RPC 一致
 * 运行：yarn test:jest --testPathPattern=parseEnvJsonPayload
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => {
  toEqual: (expected: unknown) => void
  toBe: (expected: unknown) => void
}

import { parseEnvJsonPayload } from './parseEnvJsonPayload.js'

describe('parseEnvJsonPayload', () => {
  it('should return null for empty / undefined', () => {
    expect(parseEnvJsonPayload(undefined)).toBe(null)
    expect(parseEnvJsonPayload(null)).toBe(null)
    expect(parseEnvJsonPayload('')).toBe(null)
    expect(parseEnvJsonPayload('   ')).toBe(null)
  })

  it('should parse plain JSON object (as loaders deliver after unquoting .env value)', () => {
    const obj = parseEnvJsonPayload('{"flashbots_enabled":true,"refund_percent":50}')
    expect(obj).toEqual({ flashbots_enabled: true, refund_percent: 50 })
  })

  it('should parse private_rpc-shaped payload with nested refunds array', () => {
    const raw =
      '{"flashbots_enabled":true,"refund_percent":50,"flashbots_read_rpc_url":"https://your-read.node","flashbots_mev_refunds_json":[{"address":"0x1111111111111111111111111111111111111111","percent":40},{"address":"0x2222222222222222222222222222222222222222","percent":30}]}'
    const obj = parseEnvJsonPayload(raw) as Record<string, unknown>
    expect(obj.flashbots_enabled).toBe(true)
    expect(obj.refund_percent).toBe(50)
    expect(obj.flashbots_read_rpc_url).toBe('https://your-read.node')
    expect(Array.isArray(obj.flashbots_mev_refunds_json)).toBe(true)
    expect((obj.flashbots_mev_refunds_json as unknown[]).length).toBe(2)
  })

  it('should parse double-encoded JSON string (quoted JSON text)', () => {
    const inner = '{"a":1}'
    const wrapped = JSON.stringify(inner)
    expect(parseEnvJsonPayload(wrapped)).toEqual({ a: 1 })
  })

  it('should return null for invalid JSON', () => {
    expect(parseEnvJsonPayload('{not json')).toBe(null)
  })
})
