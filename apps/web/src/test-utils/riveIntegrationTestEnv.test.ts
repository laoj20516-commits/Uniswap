import {
  blockRiveAnimationFrames,
  installRiveAnimationFrameGuard,
  restoreRiveAnimationFrameGuard,
} from 'test-utils/riveIntegrationTestEnv'

describe('riveIntegrationTestEnv animation frame guard', () => {
  afterEach(() => {
    restoreRiveAnimationFrameGuard()
  })

  it('should cancel pending rAF callbacks when blocked before they run', async () => {
    installRiveAnimationFrameGuard()
    const callback = jest.fn()

    requestAnimationFrame(callback)
    blockRiveAnimationFrames()
    requestAnimationFrame(jest.fn())

    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })

    expect(callback).not.toHaveBeenCalled()
  })

  it('should run requestAnimationFrame callbacks again after restore()', async () => {
    installRiveAnimationFrameGuard()
    blockRiveAnimationFrames()
    restoreRiveAnimationFrameGuard()

    const callback = jest.fn()
    requestAnimationFrame(callback)
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve())
    })
    expect(callback).toHaveBeenCalled()
  })
})
