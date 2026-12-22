import {
  isHookUserApproved,
  needsHookApprovalBeforeContinue,
  normalizeHookAddress,
  toHookModalAddress,
} from 'pages/Pool/Positions/create/hookAddressUtils'

describe('hookAddressUtils', () => {
  const LOWER = '0x1234567890123456789012345678901234567890'
  const CHECKSUMMED = '0x1234567890123456789012345678901234567890'

  it('should normalize valid hook addresses deterministically', () => {
    expect(normalizeHookAddress(LOWER)).toBe(LOWER)
    expect(normalizeHookAddress('not-an-address')).toBeUndefined()
  })

  it('should treat checksum and lowercase as approved when equal', () => {
    expect(isHookUserApproved(LOWER, CHECKSUMMED)).toBe(true)
    expect(isHookUserApproved(LOWER, undefined)).toBe(false)
  })

  it('should produce modal address from normalized hook', () => {
    expect(toHookModalAddress(LOWER)).toBe(LOWER)
    expect(toHookModalAddress('bad')).toBeUndefined()
  })

  it('should not require approval when hook is unset', () => {
    expect(needsHookApprovalBeforeContinue(undefined, undefined)).toBe(false)
  })

  it('should require approval when hook is set but not user-approved', () => {
    expect(needsHookApprovalBeforeContinue(LOWER, undefined)).toBe(true)
    expect(needsHookApprovalBeforeContinue(LOWER, LOWER)).toBe(false)
  })
})
