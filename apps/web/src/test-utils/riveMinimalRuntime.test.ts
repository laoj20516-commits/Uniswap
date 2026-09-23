import { EventType, Rive, RiveFile, RuntimeLoader } from '@rive-app/canvas'
import {
  blockRiveAnimationFrames,
  cancelPendingRiveAnimationFrames,
  createRiveIntegrationTestLifecycle,
} from 'test-utils/riveIntegrationTestEnv'

/**
 * 最小复现：不经 `useRive`，直接 `new Rive({...})`，便于区分「fetch/nock 字节」与「react-canvas 双实例 / offscreen」等。
 */
describe('Rive minimal runtime (canvas package)', () => {
  jest.setTimeout(120_000)

  const riveLifecycle = createRiveIntegrationTestLifecycle({
    wasmNockTimes: 80,
    rivNockTimes: 80,
  })

  beforeEach(() => {
    riveLifecycle.prepare()
  })

  afterEach(async () => {
    await riveLifecycle.teardown()
  })

  it('should init RiveFile from fixture URL (surfaces decode errors)', async () => {
    await RuntimeLoader.awaitInstance()
    const rf = new RiveFile({
      src: 'http://localhost/__fixture__/vehicles-sample.riv',
      enableRiveAssetCDN: false,
    })
    await expect(rf.init()).resolves.toBeUndefined()
    blockRiveAnimationFrames()
    rf.cleanup()
    cancelPendingRiveAnimationFrames()
  })

  it('should load vehicles-sample.riv after wasm (no offscreen)', async () => {
    await RuntimeLoader.awaitInstance()

    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 240
    document.body.appendChild(canvas)

    const rive = new Rive({
      canvas,
      src: 'http://localhost/__fixture__/vehicles-sample.riv',
      artboard: 'Truck',
      animations: 'bouncing9',
      autoplay: false,
      useOffscreenRenderer: false,
      isTouchScrollEnabled: true,
    })

    await expect(
      new Promise<void>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Rive load timeout')), 60_000)
        rive.on(EventType.Load, () => {
          clearTimeout(t)
          resolve()
        })
        rive.on(EventType.LoadError, (ev) => {
          clearTimeout(t)
          const detail = ev && typeof ev === 'object' && 'data' in ev ? (ev as { data: unknown }).data : ev
          reject(new Error(`LoadError: ${JSON.stringify(detail)}`))
        })
      }),
    ).resolves.toBeUndefined()

    expect(canvas).toBeInstanceOf(HTMLCanvasElement)

    blockRiveAnimationFrames()
    rive.cleanup()
    canvas.remove()
    cancelPendingRiveAnimationFrames()
  })
})
