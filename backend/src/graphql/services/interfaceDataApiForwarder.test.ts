import { describe, expect, it } from '@jest/globals'
import { documentDeclaresOperation } from './interfaceDataApiForwarder.js'

describe('interfaceDataApiForwarder', () => {
  describe('documentDeclaresOperation', () => {
    it('should match TokenPrice in tokenCharts-style document', () => {
      const src = `
query TokenPrice($chain: Chain!) { token(chain: $chain) { id } }
query Other { x }
`
      expect(documentDeclaresOperation(src, 'TokenPrice')).toBe(true)
      expect(documentDeclaresOperation(src, 'Other')).toBe(true)
      expect(documentDeclaresOperation(src, 'TokenPric')).toBe(false)
    })

    it('should match isV3SubgraphStale', () => {
      expect(documentDeclaresOperation('query isV3SubgraphStale($chain: Chain!) { x }', 'isV3SubgraphStale')).toBe(true)
    })

    it('should reject invalid operation names', () => {
      expect(documentDeclaresOperation('query Foo { x }', 'Foo;DROP')).toBe(false)
    })
  })
})
