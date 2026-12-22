/**
 * Lock startup ordering in `index.tsx`:
 * `createRoot(...).render(...)` must be deferred until `riveWasmReady` settles.
 */
describe('index bootstrap ordering', () => {
  function createDeferred<T = void>() {
    let resolve!: (value: T | PromiseLike<T>) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }

  beforeEach(() => {
    jest.resetModules()
    document.body.innerHTML = '<div id="root"></div>'
  })

  it('should wait for riveWasmReady before createRoot().render()', async () => {
    const deferred = createDeferred<void>()

    const renderMock = jest.fn()
    const createRootMock = jest.fn(() => ({ render: renderMock }))

    jest.doMock('sideEffects', () => ({}))
    jest.doMock('utils/serviceWorker', () => ({ unregister: jest.fn() }))
    jest.doMock('utils/blockedPaths', () => ({ primeBlockedPathsSnapshot: jest.fn() }))
    jest.doMock('uniswap/src/components/modals/ScrollLock.web', () => ({ initializeScrollWatcher: jest.fn() }))
    jest.doMock('indexEntryPreamble', () => ({ configureInterfaceEntryPreamble: jest.fn() }))
    jest.doMock('indexRoot', () => ({ InterfaceApplicationRoot: () => null }))
    jest.doMock('setupRive', () => ({ riveWasmReady: deferred.promise }))
    jest.doMock('connection/bootstrapWalletPersistence', () => ({
      bootstrapWalletPersistence: jest.fn().mockResolvedValue(undefined),
    }))
    jest.doMock('react-dom/client', () => ({ createRoot: createRootMock }))

    await jest.isolateModulesAsync(async () => {
      await import('./index')
    })

    // Not resolved yet: render path must remain blocked.
    expect(createRootMock).not.toHaveBeenCalled()
    expect(renderMock).not.toHaveBeenCalled()

    deferred.resolve()
    await Promise.resolve()
    await Promise.resolve()

    expect(createRootMock).toHaveBeenCalledTimes(1)
    expect(renderMock).toHaveBeenCalledTimes(1)
  })

})

