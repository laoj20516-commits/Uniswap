import { describe, expect, it } from '@jest/globals'
import { readUniswapDataApiMirrorGraphql } from './readUniswapDataApiMirrorGraphql.js'

describe('readUniswapDataApiMirrorGraphql', () => {
  it('should read web/SimpleToken.graphql', () => {
    const s = readUniswapDataApiMirrorGraphql('web/SimpleToken.graphql')
    expect(s.length).toBeGreaterThan(20)
    expect(s).toContain('fragment')
  })

  it('should reject path traversal', () => {
    expect(() => readUniswapDataApiMirrorGraphql('web/../manifest.json')).toThrow()
  })

  it('should reject non-graphql', () => {
    expect(() => readUniswapDataApiMirrorGraphql('web/foo.txt')).toThrow()
  })
})
