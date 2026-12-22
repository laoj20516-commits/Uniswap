import { describe, expect, it } from '@jest/globals'
import { Chain } from '../../types/chain.js'
import { validateChainFromChainIdSafe } from './validation.js'

describe('validateChainFromChainIdSafe extension chainIds', () => {
  it('should accept Linea (59144) as UNKNOWN_CHAIN', () => {
    expect(validateChainFromChainIdSafe(59144, 'chainId')).toBe(Chain.UnknownChain)
  })
})
