import type { TokenList } from '@uniswap/token-lists'
import { sanitizeTokenListSymbolsForSchemaCompliance } from 'utils/sanitizeTokenListSymbols'

const minimalList = (tokens: TokenList['tokens']): TokenList => ({
  name: 't',
  timestamp: '2020-01-01T00:00:00.000Z',
  version: { major: 1, minor: 0, patch: 0 },
  tokens,
})

describe('sanitizeTokenListSymbolsForSchemaCompliance', () => {
  it('should strip whitespace from symbols', () => {
    const out = sanitizeTokenListSymbolsForSchemaCompliance(
      minimalList([
        {
          chainId: 1,
          address: '0x0000000000000000000000000000000000000001',
          decimals: 18,
          name: 'Bad Symbol',
          symbol: ' A B ',
        },
      ]),
    )
    expect(out.tokens[0]?.symbol).toBe('AB')
  })

  it('should truncate symbols to 20 characters after removing whitespace', () => {
    const long = 'a'.repeat(10) + ' ' + 'b'.repeat(15)
    const out = sanitizeTokenListSymbolsForSchemaCompliance(
      minimalList([
        {
          chainId: 1,
          address: '0x0000000000000000000000000000000000000002',
          decimals: 18,
          name: 'Long',
          symbol: long,
        },
      ]),
    )
    expect(out.tokens[0]?.symbol).toHaveLength(20)
    expect(out.tokens[0]?.symbol).toBe('a'.repeat(10) + 'b'.repeat(10))
  })

  it('should leave valid symbols unchanged', () => {
    const tokens: TokenList['tokens'] = [
      {
        chainId: 1,
        address: '0x0000000000000000000000000000000000000003',
        decimals: 18,
        name: 'OK',
        symbol: 'ETH',
      },
    ]
    const input = minimalList(tokens)
    const out = sanitizeTokenListSymbolsForSchemaCompliance(input)
    expect(out.tokens[0]).toBe(input.tokens[0])
  })

  it('should sanitize tokenMap values when present', () => {
    const token = {
      chainId: 1,
      address: '0x0000000000000000000000000000000000000004',
      decimals: 18,
      name: 'Mapped',
      symbol: ' X ',
    }
    const out = sanitizeTokenListSymbolsForSchemaCompliance({
      ...minimalList([token]),
      tokenMap: { '1_0x4': { ...token, symbol: ' Y ' } },
    })
    expect(out.tokenMap?.['1_0x4']?.symbol).toBe('Y')
  })
})
