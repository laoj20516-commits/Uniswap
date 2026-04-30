/**
 * graphQLHttpRequestGuards — variables 形状与体积/深度限制
 *
 * 运行：node scripts/run-jest.mjs --runTestsByPath src/graphql/graphQLHttpRequestGuards.test.ts
 * 或：yarn test --testPathPattern=graphQLHttpRequestGuards\\.test
 */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
}

import { validateAndNormalizeGraphQLHttpBody } from './graphQLHttpRequestGuards.js'

describe('validateAndNormalizeGraphQLHttpBody', () => {
  it('should accept missing variables as empty object', () => {
    const r = validateAndNormalizeGraphQLHttpBody({ query: '{ __typename }' })
    expect(r.ok).toBe(true)
    if (r.ok) {expect(r.body.variables).toEqual({})}
  })

  it('should reject variables as array', () => {
    const r = validateAndNormalizeGraphQLHttpBody({
      query: '{ __typename }',
      variables: [] as unknown as Record<string, unknown>,
    })
    expect(r.ok).toBe(false)
  })

  it('should parse variables JSON string to object', () => {
    const r = validateAndNormalizeGraphQLHttpBody({
      query: '{ __typename }',
      variables: '{"chain":"ETHEREUM"}' as unknown as Record<string, unknown>,
    })
    expect(r.ok).toBe(true)
    if (r.ok) {expect((r.body.variables as { chain: string }).chain).toBe('ETHEREUM')}
  })

  it('should reject excessive nesting', () => {
    let deep: Record<string, unknown> = { x: 1 }
    for (let i = 0; i < 30; i++) {
      deep = { nest: deep }
    }
    const r = validateAndNormalizeGraphQLHttpBody({ query: '{ __typename }', variables: deep })
    expect(r.ok).toBe(false)
  })
})
