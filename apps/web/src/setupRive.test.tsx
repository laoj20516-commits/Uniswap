const setWasmUrl = jest.fn()

jest.mock('@rive-app/react-canvas', () => ({
  RuntimeLoader: {
    setWasmUrl,
  },
}))

describe('setupRive', () => {
  const envRecord = process.env as Record<string, string | undefined>
  const savedNodeEnv = envRecord.NODE_ENV
  const savedJestWorkerId = envRecord.JEST_WORKER_ID

  async function importFreshModule() {
    let mod: typeof import('./setupRive') | undefined
    await jest.isolateModulesAsync(async () => {
      mod = await import('./setupRive')
    })
    return mod!
  }

  beforeEach(() => {
    jest.resetModules()
    jest.clearAllMocks()
  })

  afterEach(() => {
    jest.dontMock('@rive-app/canvas/rive.wasm')
    if (savedNodeEnv === undefined) {delete envRecord.NODE_ENV}
    else {envRecord.NODE_ENV = savedNodeEnv}
    if (savedJestWorkerId === undefined) {delete envRecord.JEST_WORKER_ID}
    else {envRecord.JEST_WORKER_ID = savedJestWorkerId}
  })

  it('should resolve immediately in jest worker mode and skip wasm binding', async () => {
    envRecord.JEST_WORKER_ID = '1'
    const mod = await importFreshModule()
    await expect(mod.riveWasmReady).resolves.toBeUndefined()
    expect(setWasmUrl).not.toHaveBeenCalled()
  })

  it('should bind bundled wasm URL before app render when not in jest worker', async () => {
    delete envRecord.JEST_WORKER_ID
    envRecord.NODE_ENV = 'production'
    jest.doMock('@rive-app/canvas/rive.wasm', () => ({
      __esModule: true,
      default: '/static/media/rive.123.wasm',
    }))

    const mod = await importFreshModule()
    await mod.riveWasmReady

    expect(setWasmUrl).toHaveBeenCalledTimes(1)
    expect(setWasmUrl).toHaveBeenCalledWith('/static/media/rive.123.wasm')
  })

  it('should warn in development when bundled wasm cannot be resolved', async () => {
    delete envRecord.JEST_WORKER_ID
    envRecord.NODE_ENV = 'development'
    const err = new Error('mock wasm load failure')
    jest.doMock('@rive-app/canvas/rive.wasm', () => {
      throw err
    })
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})

    const mod = await importFreshModule()
    await mod.riveWasmReady

    expect(setWasmUrl).not.toHaveBeenCalled()
    expect(warnSpy).toHaveBeenCalledWith(
      '[Rive] Failed to resolve bundled wasm URL; runtime may fallback to CDN.',
      err,
    )
  })

  it('should not warn outside development when wasm import fails', async () => {
    delete envRecord.JEST_WORKER_ID
    envRecord.NODE_ENV = 'production'
    jest.doMock('@rive-app/canvas/rive.wasm', () => {
      throw new Error('mock wasm load failure')
    })
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {})

    const mod = await importFreshModule()
    await mod.riveWasmReady

    expect(setWasmUrl).not.toHaveBeenCalled()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it('should render null component output in a consistent isolated module environment', async () => {
    envRecord.JEST_WORKER_ID = '1'
    await jest.isolateModulesAsync(async () => {
      const React = await import('react')
      const ReactDOMServer = await import('react-dom/server')
      const mod = await import('./setupRive')
      const html = ReactDOMServer.renderToStaticMarkup(React.createElement(mod.default))
      expect(html).toBe('')
    })
  })
})

