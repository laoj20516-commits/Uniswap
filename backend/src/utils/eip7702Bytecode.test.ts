import { describe, expect, it } from '@jest/globals'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from '../../../packages/uniswap/src/constants/caliburDeployments.js'
import { buildEip7702DelegationBytecode, parseEip7702DelegateFromCode } from './eip7702Bytecode.js'

describe('eip7702Bytecode', () => {
  const impl = OFFICIAL_CALIBUR_DELEGATION_ADDRESS

  it('round-trips delegation designator', () => {
    const code = buildEip7702DelegationBytecode(impl)
    expect(parseEip7702DelegateFromCode(code)?.toLowerCase()).toBe(impl.toLowerCase())
  })

  it('returns null for plain EOA code', () => {
    expect(parseEip7702DelegateFromCode('0x')).toBeNull()
  })
})
