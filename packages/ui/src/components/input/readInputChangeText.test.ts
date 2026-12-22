import { readInputChangeText } from 'ui/src/components/input/readInputChangeText'

describe('readInputChangeText', () => {
  it('should return nativeEvent.text from a React Native change event', () => {
    expect(readInputChangeText({ nativeEvent: { text: 'alice' } })).toBe('alice')
  })

  it('should return target.value from a DOM input event', () => {
    expect(readInputChangeText({ target: { value: 'bob' } })).toBe('bob')
  })

  it('should return undefined for malformed events', () => {
    expect(readInputChangeText(undefined)).toBeUndefined()
    expect(readInputChangeText(null)).toBeUndefined()
    expect(readInputChangeText({ nativeEvent: {} })).toBeUndefined()
  })
})
