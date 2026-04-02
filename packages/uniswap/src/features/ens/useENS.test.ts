import { getCompletedENSName } from 'uniswap/src/features/ens/useENS'

describe('getCompletedENSName', () => {
  it('should return null for empty or whitespace-only input', () => {
    expect(getCompletedENSName(null)).toBeNull()
    expect(getCompletedENSName('')).toBeNull()
    expect(getCompletedENSName('   ')).toBeNull()
  })

  it('should return null for uni to avoid uni.eth timeout', () => {
    expect(getCompletedENSName('uni')).toBeNull()
  })

  it('should append .eth for a single label without dots', () => {
    expect(getCompletedENSName('nick')).toBe('nick.eth')
    expect(getCompletedENSName('  vitalik  ')).toBe('vitalik.eth')
  })

  it('should not append .eth when input already contains a dot (ENS multi-TLD / subdomains)', () => {
    expect(getCompletedENSName('foo.bar')).toBe('foo.bar')
    expect(getCompletedENSName('sub.vitalik.eth')).toBe('sub.vitalik.eth')
    expect(getCompletedENSName('name.xyz')).toBe('name.xyz')
  })

  it('should leave names that already end with .eth unchanged', () => {
    expect(getCompletedENSName('nick.eth')).toBe('nick.eth')
  })
})
