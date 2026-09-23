import { afterEach, describe, expect, it } from '@jest/globals'
import {
  getQuoteSubgraphQueryTimeoutMs,
  shouldSkipSubgraphWhenGraphPoolWarm,
} from './quoteSubgraphConfig.js'

describe('quoteSubgraphConfig', () => {
  const env = process.env

  afterEach(() => {
    process.env = env
  })

  it('should default quote subgraph timeout to 2500ms', () => {
    delete process.env.QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS
    expect(getQuoteSubgraphQueryTimeoutMs()).toBe(2500)
  })

  it('should honor QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS when set', () => {
    process.env.QUOTE_SUBGRAPH_QUERY_TIMEOUT_MS = '1200'
    expect(getQuoteSubgraphQueryTimeoutMs()).toBe(1200)
  })

  it('should skip subgraph when graph warm by default', () => {
    delete process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM
    expect(shouldSkipSubgraphWhenGraphPoolWarm()).toBe(true)
  })

  it('should allow subgraph when QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM=false', () => {
    process.env.QUOTE_SKIP_SUBGRAPH_WHEN_GRAPH_WARM = 'false'
    expect(shouldSkipSubgraphWhenGraphPoolWarm()).toBe(false)
  })
})
