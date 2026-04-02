import { describe, expect, it } from '@jest/globals'
import { getChainApolloClientOptionsFromContext } from './chainApolloClientOptionsFromContext.js'

describe('getChainApolloClientOptionsFromContext', () => {
  it('should return undefined when context is undefined', () => {
    expect(getChainApolloClientOptionsFromContext(undefined)).toBeUndefined()
  })

  it('should return undefined when timeout is missing, zero, or negative', () => {
    expect(getChainApolloClientOptionsFromContext({})).toBeUndefined()
    expect(getChainApolloClientOptionsFromContext({ subgraphQueryTimeout: 0 })).toBeUndefined()
    expect(getChainApolloClientOptionsFromContext({ subgraphQueryTimeout: -1 })).toBeUndefined()
  })

  it('should return queryTimeout when subgraphQueryTimeout is positive', () => {
    expect(getChainApolloClientOptionsFromContext({ subgraphQueryTimeout: 12_000 })).toEqual({
      queryTimeout: 12_000,
    })
  })
})
