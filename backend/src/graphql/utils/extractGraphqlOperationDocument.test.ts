import { describe, expect, it } from '@jest/globals'
import { extractGraphqlOperationDocument } from './extractGraphqlOperationDocument.js'

describe('extractGraphqlOperationDocument', () => {
  it('should include only the named operation and transitive fragments', () => {
    const source = `
fragment TokenBasicInfoParts on Token { id symbol }
fragment TokenFeeDataParts on Token { feeData { buyFeeBps } }
fragment Unused on Token { name }

query TokenProjects($contracts: [ContractInput!]!) {
  tokenProjects(contracts: $contracts) {
    tokens {
      ...TokenBasicInfoParts
      ...TokenFeeDataParts
    }
  }
}

query BrokenNft {
  portfolios { nftBalances(first: 1) { edges { node { id } } } }
}
`
    const out = extractGraphqlOperationDocument(source, 'TokenProjects')
    expect(out).toContain('query TokenProjects')
    expect(out).toContain('fragment TokenBasicInfoParts')
    expect(out).toContain('fragment TokenFeeDataParts')
    expect(out).not.toContain('BrokenNft')
    expect(out).not.toContain('fragment Unused')
    expect(out).not.toContain('nftBalances')
  })

  it('should throw when operation is missing', () => {
    expect(() => extractGraphqlOperationDocument('query Foo { x }', 'Bar')).toThrow(/not found/)
  })
})
