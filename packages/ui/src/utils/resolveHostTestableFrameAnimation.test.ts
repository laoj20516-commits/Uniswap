import { resolveHostTestableButtonFrameProps } from 'ui/src/utils/resolveHostTestableFrameAnimation'

describe('resolveHostTestableButtonFrameProps', () => {
  it('should omit animation when host test id is present and animation was not passed', () => {
    const { frameProps, animationForFrame } = resolveHostTestableButtonFrameProps({
      'data-testid': 'btn',
      variant: 'branded',
    })
    expect(frameProps.testID).toBe('btn')
    expect('animation' in frameProps).toBe(false)
    expect(animationForFrame).toBeUndefined()
  })

  it('should use fast animation when no host test id and animation was not passed', () => {
    const { animationForFrame } = resolveHostTestableButtonFrameProps({
      variant: 'default',
    })
    expect(animationForFrame).toBe('fast')
  })

  it('should respect explicit animation from caller', () => {
    const { animationForFrame } = resolveHostTestableButtonFrameProps({
      animation: 'lazy',
      testID: 'x',
    })
    expect(animationForFrame).toBe('lazy')
  })
})
