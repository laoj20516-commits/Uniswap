import { createMockMediaQueryList } from 'test-utils/matchMediaTestDoubles'
import { addMediaQueryListener, removeMediaQueryListener } from 'utils/matchMedia'

describe('addMediaQueryListener', () => {
  test('adds event listener to media query', () => {
    const addEventListener = jest.fn()
    const addListener = jest.fn()
    const mediaQuery = createMockMediaQueryList({
      addEventListener: addEventListener as MediaQueryList['addEventListener'],
      addListener: addListener as MediaQueryList['addListener'],
    })

    const listener = jest.fn()
    addMediaQueryListener(mediaQuery, listener)

    expect(addEventListener).toHaveBeenCalledWith('change', listener)
    expect(addListener).not.toHaveBeenCalled()
  })

  test('falls back to addListener for older browsers', () => {
    const addListener = jest.fn()
    const mediaQuery = createMockMediaQueryList({
      addListener: addListener as MediaQueryList['addListener'],
      addEventListener: (() => {
        throw new Error('not supported')
      }) as MediaQueryList['addEventListener'],
    })

    const listener = jest.fn()
    addMediaQueryListener(mediaQuery, listener)

    expect(addListener).toHaveBeenCalledWith(listener)
  })
})

describe('removeMediaQueryListener', () => {
  test('removes event listener from media query', () => {
    const removeEventListener = jest.fn()
    const removeListener = jest.fn()
    const mediaQuery = createMockMediaQueryList({
      removeEventListener: removeEventListener as MediaQueryList['removeEventListener'],
      removeListener: removeListener as MediaQueryList['removeListener'],
    })

    const listener = jest.fn()
    removeMediaQueryListener(mediaQuery, listener)

    expect(removeEventListener).toHaveBeenCalledWith('change', listener)
    expect(removeListener).not.toHaveBeenCalled()
  })

  test('falls back to removeListener for older browsers', () => {
    const removeListener = jest.fn()
    const mediaQuery = createMockMediaQueryList({
      removeListener: removeListener as MediaQueryList['removeListener'],
      removeEventListener: (() => {
        throw new Error('not supported')
      }) as MediaQueryList['removeEventListener'],
    })

    const listener = jest.fn()
    removeMediaQueryListener(mediaQuery, listener)

    expect(removeListener).toHaveBeenCalledWith(listener)
  })
})
