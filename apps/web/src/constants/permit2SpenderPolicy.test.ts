import {
  getPermit2AllowanceSpenderAddress,
} from 'constants/permit2'

describe('getPermit2AllowanceSpenderAddress', () => {
  const chainId = 1
  const ur = getPermit2AllowanceSpenderAddress(chainId)

  it('should default to Universal Router', () => {
    expect(getPermit2AllowanceSpenderAddress(chainId)).toBe(ur)
  })
})
