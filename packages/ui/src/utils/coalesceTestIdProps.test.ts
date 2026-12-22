import { coalesceTestIdProps, getHostTestId, splitHostTestId } from 'ui/src/utils/coalesceTestIdProps'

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

describe('splitHostTestId', () => {
  it('should consume testID as hostTestId and omit it from frameProps', () => {
    const onPress = (): void => {}
    const { hostTestId, frameProps } = splitHostTestId({ testID: 'adaptive-web-modal-overlay', onPress })
    expect(hostTestId).toBe('adaptive-web-modal-overlay')
    expect(frameProps).toEqual({ onPress })
    expect('testID' in frameProps).toBe(false)
  })

  it('should map data-testid onto hostTestId', () => {
    const { hostTestId, frameProps } = splitHostTestId({ 'data-testid': 'from-data', zIndex: 1 })
    expect(hostTestId).toBe('from-data')
    expect(frameProps).toEqual({ zIndex: 1 })
  })

  it('should return undefined hostTestId when the coalesced id is empty', () => {
    const { hostTestId, frameProps } = splitHostTestId({ testID: '' })
    expect(hostTestId).toBeUndefined()
    expect(frameProps).toEqual({})
  })
})
