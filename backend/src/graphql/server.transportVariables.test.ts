/**
 * 传输层 variables 剥离：与 Apollo 入参契约一致，无需启动 Apollo。
 */
import { describe, expect, it } from '@jest/globals'
import {
  stripUniswapGraphqlTransportVariables,
  UNISWAP_GRAPHQL_TRANSPORT_VARIABLE_KEYS,
} from './transportVariables.js'

describe('stripUniswapGraphqlTransportVariables', () => {
  it('should remove only transport keys and keep GraphQL operation variables', () => {
    const inVars = {
      chain: 'ETHEREUM',
      token: '0x0000000000000000000000000000000000000000',
      logLevel: 'debug',
      subgraphQueryTimeout: 12_000,
      requestId: 'req-test',
      userId: '0xabc',
    }
    const out = stripUniswapGraphqlTransportVariables(inVars)
    expect(out).toEqual({
      chain: 'ETHEREUM',
      token: '0x0000000000000000000000000000000000000000',
    })
    expect(UNISWAP_GRAPHQL_TRANSPORT_VARIABLE_KEYS.length).toBeGreaterThan(0)
  })

  it('should not mutate the input object', () => {
    const inVars = { chain: 'BASE', logLevel: 'off' }
    stripUniswapGraphqlTransportVariables(inVars)
    expect(inVars.logLevel).toBe('off')
  })
})
