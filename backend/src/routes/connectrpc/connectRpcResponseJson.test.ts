/**
 * connectRpcResponseToJson：与 protobuf Message.toJson 约定一致
 *
 * 运行：yarn test --testPathPattern=connectRpcResponseJson
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: unknown) => { toEqual: (expected: unknown) => void; toBe: (expected: unknown) => void }

import { connectRpcResponseToJson } from './connectRpcResponseJson.js'

describe('connectRpcResponseToJson', () => {
  it('should call toJson on Message-like objects', () => {
    const plain = { foo: 1 }
    const msg = {
      toJson() {
        return { foo: 1, bar: 2 }
      },
    }
    expect(connectRpcResponseToJson(msg)).toEqual({ foo: 1, bar: 2 })
    expect(connectRpcResponseToJson(plain)).toBe(plain)
  })

  it('should return null/undefined as-is', () => {
    expect(connectRpcResponseToJson(null)).toBe(null)
    expect(connectRpcResponseToJson(undefined)).toBe(undefined)
  })
})
