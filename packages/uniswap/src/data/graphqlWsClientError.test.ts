import { describe, expect, it } from '@jest/globals'
import { normalizeGraphqlWsSubscribeError } from 'uniswap/src/data/graphqlWsClientError'

describe('normalizeGraphqlWsSubscribeError', () => {
  it('should extract httpStatus from Error message', () => {
    const n = normalizeGraphqlWsSubscribeError(new Error('Unexpected server response: 404'))
    expect(n.kind).toBe('error')
    expect(n.httpStatus).toBe(404)
    expect(n.message).toContain('404')
    expect(JSON.stringify(n)).toContain('404')
  })

  it('should map close-like objects with code/reason to a stable message', () => {
    const n = normalizeGraphqlWsSubscribeError({ code: 1006, reason: '' })
    expect(n.kind).toBe('close')
    expect(n.wsCloseCode).toBe(1006)
    expect(n.message.length).toBeGreaterThan(0)
    expect(JSON.stringify(n)).toContain('1006')
  })

  it('should not produce empty JSON for a plain empty object', () => {
    const n = normalizeGraphqlWsSubscribeError({})
    expect(n.message.length).toBeGreaterThan(0)
    const json = JSON.stringify(n)
    expect(json).not.toBe('{}')
    expect(json).toContain('message')
  })
})
