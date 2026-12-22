import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from 'uniswap/src/constants/caliburDeployments'
import { buildEip7702DesignatorCode, parseEip7702DelegateFromCode } from 'test-fixtures/anvil/eip7702AnvilDelegation'

describe('eip7702AnvilDelegation', () => {
  const impl = OFFICIAL_CALIBUR_DELEGATION_ADDRESS

  it('should build and parse a 7702 designator for Uniswap delegation impl', () => {
    const code = buildEip7702DesignatorCode(impl)
    expect(code).toBe(`0xef0100${impl.slice(2).toLowerCase()}`)
    expect(parseEip7702DelegateFromCode(code)?.toLowerCase()).toBe(impl.toLowerCase())
  })

  it('should return null for plain EOA code', () => {
    expect(parseEip7702DelegateFromCode('0x')).toBeNull()
    expect(parseEip7702DelegateFromCode('0x608060405234')).toBeNull()
  })
})
