import { describe, it, expect } from '@jest/globals'
import { redactSubgraphUrlForLog } from './redactSubgraphUrlForLog.js'

describe('redactSubgraphUrlForLog', () => {
  it('should mask The Graph gateway /api/{key}/ segment', () => {
    const raw =
      'https://gateway.thegraph.com/api/f331d8968ff8bae889a7a4f1e4f1d020/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV'
    expect(redactSubgraphUrlForLog(raw)).toBe(
      'https://gateway.thegraph.com/api/***/subgraphs/id/5zvR82QoaXYFyDEKLZ9t6v9adgnptxYpKpSbxtgVENFV',
    )
  })

  it('should leave URLs without /api/{token}/ unchanged', () => {
    expect(redactSubgraphUrlForLog('http://localhost:8000/subgraphs/name/uniswap/uniswap-v3')).toBe(
      'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3',
    )
  })
})
