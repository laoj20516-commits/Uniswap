import exampleList from './schema/example.tokenlist.json'
import { isTokenListCore, isVersion } from '../src'

describe('isVersion', () => {
  it('should return true for a valid Version object', () => {
    expect(isVersion({ major: 1, minor: 2, patch: 3 })).toBe(true)
  })

  it('should return false for null, arrays, and partial objects', () => {
    expect(isVersion(null)).toBe(false)
    expect(isVersion([])).toBe(false)
    expect(isVersion({ major: 1, minor: 2 })).toBe(false)
    expect(isVersion({ major: '1', minor: 2, patch: 3 })).toBe(false)
  })
})

describe('isTokenListCore', () => {
  it('should return true for example token list core fields', () => {
    expect(isTokenListCore(exampleList)).toBe(true)
  })

  it('should return false when version or tokens are missing', () => {
    expect(isTokenListCore({ name: 'x', timestamp: 't', version: { major: 1 }, tokens: [] })).toBe(false)
    expect(isTokenListCore({ name: 'x', timestamp: 't', version: { major: 1, minor: 0, patch: 0 } })).toBe(false)
  })
})
