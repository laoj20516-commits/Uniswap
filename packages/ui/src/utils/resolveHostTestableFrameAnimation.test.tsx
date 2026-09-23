import {
  DEFAULT_BUTTON_ANIMATION,
  getButtonFrameAnimationProps,
  resolveHostTestableButtonFrameProps,
  resolveStableButtonFrameAnimation,
} from 'ui/src/utils/resolveHostTestableFrameAnimation'

describe('resolveHostTestableButtonFrameProps', () => {
  it('should keep host test id on frame props for native and always use default animation', () => {
    const { frameProps, hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
      'data-testid': 'btn',
      variant: 'branded',
    })
    expect(hostTestId).toBe('btn')
    // Native Jest (jest-expo): testID stays on the frame for RNTL.
    expect(frameProps.testID).toBe('btn')
    expect('animation' in frameProps).toBe(false)
    expect(animationForFrame).toBe(DEFAULT_BUTTON_ANIMATION)
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({
      animation: DEFAULT_BUTTON_ANIMATION,
    })
    expect(resolveStableButtonFrameAnimation(animationForFrame)).toBe('fast')
  })

  it('should use fast animation when no host test id and animation was not passed', () => {
    const { hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
      variant: 'default',
    })
    expect(hostTestId).toBeUndefined()
    expect(animationForFrame).toBe(DEFAULT_BUTTON_ANIMATION)
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({
      animation: DEFAULT_BUTTON_ANIMATION,
    })
  })

  it('should respect explicit animation from caller even with host test id', () => {
    const { hostTestId, animationForFrame } = resolveHostTestableButtonFrameProps({
      animation: 'lazy',
      testID: 'x',
    })
    expect(hostTestId).toBe('x')
    expect(animationForFrame).toBe('lazy')
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({ animation: 'lazy' })
  })

  it('should preserve explicit null animation without omitting the key', () => {
    const { animationForFrame } = resolveHostTestableButtonFrameProps({
      animation: null,
      testID: 'disabled-anim',
    })
    expect(animationForFrame).toBeNull()
    expect(getButtonFrameAnimationProps(animationForFrame)).toEqual({ animation: null })
  })

  it('should keep animation key present and equal when host test id appears between resolves', () => {
    const withoutId = resolveHostTestableButtonFrameProps({ variant: 'default' })
    const withId = resolveHostTestableButtonFrameProps({
      variant: 'default',
      'data-testid': 'btn-host-after-resolve',
    })
    expect(getButtonFrameAnimationProps(withoutId.animationForFrame)).toEqual(
      getButtonFrameAnimationProps(withId.animationForFrame),
    )
    expect('animation' in getButtonFrameAnimationProps(withoutId.animationForFrame)).toBe(true)
    expect('animation' in getButtonFrameAnimationProps(withId.animationForFrame)).toBe(true)
    expect(withId.hostTestId).toBe('btn-host-after-resolve')
    expect(withoutId.hostTestId).toBeUndefined()
  })
})
