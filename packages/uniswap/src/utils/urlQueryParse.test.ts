import { parseUrlQueryString, queryFromHash } from 'uniswap/src/utils/urlQueryParse'

describe('queryFromHash', () => {
  it('should return an empty string when hash has no query segment', () => {
    expect(queryFromHash('#/swap')).toBe('')
    expect(queryFromHash('#/positions/create')).toBe('')
    expect(queryFromHash('')).toBe('')
  })

  it('should return the query substring including the leading question mark', () => {
    expect(queryFromHash('#/swap?currencyA=ETH')).toBe('?currencyA=ETH')
    expect(queryFromHash('#?featureFlagOverride=gate_a')).toBe('?featureFlagOverride=gate_a')
  })

  it('should not return a single trailing character when hash lacks a query segment', () => {
    expect(queryFromHash('#/swap')).not.toBe('p')
  })
})

describe('parseUrlQueryString', () => {
  it('should return an empty object for empty or single-character input', () => {
    expect(parseUrlQueryString('')).toEqual({})
    expect(parseUrlQueryString('p')).toEqual({})
  })

  it('should parse query strings with parseArrays disabled', () => {
    expect(parseUrlQueryString('?chain=mainnet&inputCurrency=ETH')).toEqual({
      chain: 'mainnet',
      inputCurrency: 'ETH',
    })
  })
})
