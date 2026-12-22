import { afterEach, describe, expect, it, jest } from '@jest/globals'
import {
  hasNonZeroFotFees,
  normalizeFotFeeBps,
  tokenInRouteFotFieldsFromLocal,
} from './quoteService.fotFees.js'
import * as localDataService from '../graphql/services/localDataService.js'
import * as chainAddresses from '../constants/chainAddresses.js'
import { Chain } from '../types/chain.js'

describe('quoteService.fotFees', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('should omit empty and zero fee bps when normalizing', () => {
    expect(normalizeFotFeeBps(null)).toBeUndefined()
    expect(normalizeFotFeeBps('0')).toBeUndefined()
    expect(normalizeFotFeeBps('400')).toBe('400')
  })

  it('should stamp local NEURAL-style fees onto TokenInRoute fields', () => {
    jest.spyOn(chainAddresses, 'getChainFromChainId').mockReturnValue(Chain.Ethereum)
    jest.spyOn(localDataService, 'getLocalFeeData').mockReturnValue({
      buyFeeBps: '400',
      sellFeeBps: '400',
      __typename: 'FeeData',
    } as ReturnType<typeof localDataService.getLocalFeeData>)

    const fields = tokenInRouteFotFieldsFromLocal(1, '0x32b053f2cba79f80ada5078cb6b305da92bde6e1')
    expect(fields).toEqual({ buyFeeBps: '400', sellFeeBps: '400' })
    expect(hasNonZeroFotFees(fields)).toBe(true)
  })

  it('should return empty fields when local fee data is missing', () => {
    jest.spyOn(chainAddresses, 'getChainFromChainId').mockReturnValue(Chain.Ethereum)
    jest.spyOn(localDataService, 'getLocalFeeData').mockReturnValue(null)

    expect(tokenInRouteFotFieldsFromLocal(1, '0x0000000000000000000000000000000000000001')).toEqual({})
  })
})
