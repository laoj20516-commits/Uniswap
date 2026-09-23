import { describe, expect, it } from '@jest/globals'
import { AddressValidator } from '../../../graphql/utils/validation.js'
import { ChainId } from '../../../types/tradingApi.js'
import {
  parseAndValidateChainId,
  parseTxHashesQueryParam,
} from './parseQueryParams.js'

describe('parseTxHashesQueryParam', () => {
  it('should parse comma-separated string (OpenAPI form, explode false)', () => {
    expect(parseTxHashesQueryParam('0xa, 0xb ,0xc')).toEqual(['0xa', '0xb', '0xc'])
  })

  it('should parse string array (repeated query keys)', () => {
    expect(parseTxHashesQueryParam(['0xa', ' 0xb '])).toEqual(['0xa', '0xb'])
  })

  it('should ignore non-string array items without casting', () => {
    expect(parseTxHashesQueryParam(['0xa', 1, null, { x: 1 }, '0xb'])).toEqual(['0xa', '0xb'])
  })

  it('should return empty array for missing or invalid shapes', () => {
    expect(parseTxHashesQueryParam(undefined)).toEqual([])
    expect(parseTxHashesQueryParam(null)).toEqual([])
    expect(parseTxHashesQueryParam(42)).toEqual([])
    expect(parseTxHashesQueryParam({ a: '0x' })).toEqual([])
    expect(parseTxHashesQueryParam('')).toEqual([])
    expect(parseTxHashesQueryParam(', ,')).toEqual([])
  })
})

describe('parseAndValidateChainId', () => {
  it('should return GraphQL chain and Trading API ChainId for supported id', () => {
    const result = parseAndValidateChainId('1', 'chainId')
    expect(result.backendChainId).toBe(1)
    expect(result.tradingApiChainId).toBe(ChainId._1)
    expect(result.chain).toBeDefined()
  })

  it('should throw ValidationError when chainId missing', () => {
    expect(() => parseAndValidateChainId(undefined, 'chainId')).toThrow(
      AddressValidator.ValidationError,
    )
  })
})
