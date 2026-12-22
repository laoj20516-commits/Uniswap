import { coalesceTestIdProps, getHostTestId } from 'ui/src/utils/coalesceTestIdProps'

describe('coalesceTestIdProps', () => {
  it('should map data-testid to testID when testID is absent', () => {
    const onPress = (): void => {}
    const out = coalesceTestIdProps({ 'data-testid': 'foo', onPress })
    expect(out).toMatchObject({ testID: 'foo', onPress })
    expect((out as Record<string, unknown>)['data-testid']).toBeUndefined()
  })

  it('should prefer testID over data-testid when both are set', () => {
    const out = coalesceTestIdProps({ testID: 'a', 'data-testid': 'b' })
    expect(out.testID).toBe('a')
  })

  it('should map data-testId (camel D) to testID when testID is absent', () => {
    const out = coalesceTestIdProps({ 'data-testId': 'bar' })
    expect(out.testID).toBe('bar')
    expect((out as Record<string, unknown>)['data-testId']).toBeUndefined()
  })
})

describe('getHostTestId', () => {
  it('should return testID when it is a non-empty string', () => {
    expect(getHostTestId({ testID: 'x' })).toBe('x')
  })

  it('should return undefined for empty testID', () => {
    expect(getHostTestId({ testID: '' })).toBeUndefined()
  })

  it('should return undefined when testID is missing', () => {
    expect(getHostTestId({})).toBeUndefined()
  })
})
