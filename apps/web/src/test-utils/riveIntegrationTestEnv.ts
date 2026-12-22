/**
 * Helpers for Jest suites that load **real** `@rive-app/react-canvas` / `@rive-app/canvas` (WASM + `.riv`).
 *
 * `setupTests.core` calls `nock.disableNetConnect()` each test; wasm / `.riv` 由 **localhost nock** 返回
 * `fixtures/rive.wasm` 与 `vehicles-sample.riv`（`jestNockCompatibleFetch` 经 Node `http(s).request` 命中 nock，再用与 jsdom 同 realm 的 `Response`/`Blob` 二进制体；`setupTests` 另补 `Path2D` 桩，否则解码会报泛化 corrupt；删除 `instantiateStreaming`；`fetch` 挂到 `window`/`self`；每例 `reapplyJestNockCompatibleFetchBindings`）。
 *
 * `setupTests.core` also installs a no-op `IntersectionObserver` when missing; Rive's hook uses IO to start
 * rendering — this module replaces it with an implementation that reports `isIntersecting: true` once
 * `observe()` runs.
 */
import fs from 'node:fs'
import path from 'node:path'
import nock from 'nock'

const VEHICLES_SAMPLE_RIV_PATH = path.join(__dirname, 'fixtures', 'vehicles-sample.riv')
const RIVE_WASM_FIXTURE_PATH = path.join(__dirname, 'fixtures', 'rive.wasm')

/** Official `rive.wasm` bytes for the pinned `@rive-app/canvas` version (see `fixtures/`). */
export function readRiveWasmFixture(): Buffer {
  return fs.readFileSync(RIVE_WASM_FIXTURE_PATH)
}

/** Binary fixture (public Rive sample) used when production `landing-page.riv` is not served in Jest. */
export function readVehiclesSampleRiveFixture(): Buffer {
  return fs.readFileSync(VEHICLES_SAMPLE_RIV_PATH)
}

/** Allow outbound TCP only for hosts Rive + fixture delivery need (after global `disableNetConnect()`). */
export function allowRiveOutboundNetConnectInNock(): void {
  nock.enableNetConnect((host) => {
    const h = host.toLowerCase()
    return (
      h.includes('unpkg.com') ||
      h.includes('jsdelivr.net') ||
      h.includes('app.uniswap.org') ||
      h.startsWith('localhost') ||
      h.includes('127.0.0.1')
    )
  })
}

/** Point Rive wasm fetch at localhost fixture (served by {@link registerLocalhostRiveWasmNock}). */
export function setRiveWasmUrlToLocalhostFixture(): void {
  const wasmUrl = 'http://localhost/__fixture__/rive.wasm'
  /* eslint-disable @typescript-eslint/no-require-imports -- optional Rive peers; set both loaders when present */
  try {
    const { RuntimeLoader: ReactCanvasLoader } =
      require('@rive-app/react-canvas') as typeof import('@rive-app/react-canvas')
    ReactCanvasLoader.setWasmUrl(wasmUrl)
  } catch {
    // react-canvas not loaded in this suite
  }
  try {
    const { RuntimeLoader: CanvasLoader } =
      require('@rive-app/canvas') as typeof import('@rive-app/canvas')
    CanvasLoader.setWasmUrl(wasmUrl)
  } catch {
    // canvas package not loaded in this suite
  }
  /* eslint-enable @typescript-eslint/no-require-imports */
}

/** Serves committed wasm on `http://localhost` (must run each test after global `disableNetConnect()`). */
export function registerLocalhostRiveWasmNock(times = 200): void {
  nock('http://localhost')
    .get('/__fixture__/rive.wasm')
    .times(times)
    .reply(200, readRiveWasmFixture(), { 'Content-Type': 'application/wasm' })
}

type FrameRequestCallback = (time: number) => void

type AnimationFrameHost = Pick<typeof globalThis, 'requestAnimationFrame' | 'cancelAnimationFrame'>

function getAnimationFrameHosts(): AnimationFrameHost[] {
  const hosts: AnimationFrameHost[] = [globalThis]
  if (typeof window !== 'undefined' && window !== globalThis) {
    hosts.push(window as AnimationFrameHost)
  }
  return hosts
}

function assignRequestAnimationFrame(fn: typeof requestAnimationFrame): void {
  for (const host of getAnimationFrameHosts()) {
    host.requestAnimationFrame = fn
  }
}

function assignCancelAnimationFrame(fn: typeof cancelAnimationFrame): void {
  for (const host of getAnimationFrameHosts()) {
    host.cancelAnimationFrame = fn
  }
}

export type RiveAnimationFrameGuard = {
  /** Cancel tracked rAF ids; wrapper stays active until {@link restore}. */
  cancelPending: () => void
  /** Drop new rAF requests and cancel pending ids (call before `unmount` / `cleanup()`). */
  block: () => void
  /** Cancel pending ids and restore native `requestAnimationFrame`. */
  restore: () => void
}

let activeRiveAnimationFrameGuard: RiveAnimationFrameGuard | undefined

/**
 * Wrap `requestAnimationFrame` on `globalThis` and `window` so Rive suites can cancel pending
 * draw-loop callbacks on teardown. Call {@link blockRiveAnimationFrames} before unmount,
 * {@link cancelPendingRiveAnimationFrames} after `rive.cleanup()`, then
 * {@link restoreRiveAnimationFrameGuard} in suite `afterEach`.
 */
export function installRiveAnimationFrameGuard(): RiveAnimationFrameGuard {
  activeRiveAnimationFrameGuard?.restore()

  const nativeRaf =
    typeof globalThis.requestAnimationFrame === 'function'
      ? globalThis.requestAnimationFrame.bind(globalThis)
      : undefined
  const nativeCancel =
    typeof globalThis.cancelAnimationFrame === 'function'
      ? globalThis.cancelAnimationFrame.bind(globalThis)
      : undefined

  if (!nativeRaf || !nativeCancel) {
    const noopGuard: RiveAnimationFrameGuard = {
      cancelPending: () => {},
      block: () => {},
      restore: () => {},
    }
    activeRiveAnimationFrameGuard = noopGuard
    return noopGuard
  }

  const pendingIds = new Set<number>()
  let blocked = false

  const cancelPending = (): void => {
    for (const id of pendingIds) {
      nativeCancel(id)
    }
    pendingIds.clear()
  }

  const wrappedRaf = (callback: FrameRequestCallback): number => {
    if (blocked) {
      return -1
    }
    const id = nativeRaf((time: number) => {
      pendingIds.delete(id)
      if (!blocked) {
        callback(time)
      }
    })
    pendingIds.add(id)
    return id
  }

  const wrappedCancel = (id: number): void => {
    pendingIds.delete(id)
    nativeCancel(id)
  }

  assignRequestAnimationFrame(wrappedRaf)
  assignCancelAnimationFrame(wrappedCancel)

  const guard: RiveAnimationFrameGuard = {
    cancelPending,
    block: () => {
      blocked = true
      cancelPending()
    },
    restore: () => {
      blocked = false
      cancelPending()
      assignRequestAnimationFrame(nativeRaf)
      assignCancelAnimationFrame(nativeCancel)
      if (activeRiveAnimationFrameGuard === guard) {
        activeRiveAnimationFrameGuard = undefined
      }
    },
  }

  activeRiveAnimationFrameGuard = guard
  return guard
}

/** Cancel pending rAF callbacks tracked by the active guard (if any). */
export function cancelPendingRiveAnimationFrames(): void {
  activeRiveAnimationFrameGuard?.cancelPending()
}

/**
 * Stop scheduling new rAF callbacks and cancel pending ones. Call **before** React unmount or
 * `rive.cleanup()` so the draw loop cannot enqueue frames that run after the test finishes.
 */
export function blockRiveAnimationFrames(): void {
  activeRiveAnimationFrameGuard?.block()
}

/** Cancel pending rAF callbacks and restore native `requestAnimationFrame`. */
export function restoreRiveAnimationFrameGuard(): void {
  activeRiveAnimationFrameGuard?.restore()
  activeRiveAnimationFrameGuard = undefined
}

export type RiveIntegrationTestLifecycleOptions = {
  wasmNockTimes?: number
  rivNockTimes?: number
}

export type RiveIntegrationTestLifecycle = {
  prepare: () => void
  teardown: () => Promise<void>
}

/**
 * Shared `beforeEach` / `afterEach` hooks for suites that load real Rive (WASM + `.riv`).
 * Installs IO + rAF guard, then on teardown cancels pending rAF and drains macrotasks.
 */
export function createRiveIntegrationTestLifecycle(
  options: RiveIntegrationTestLifecycleOptions = {},
): RiveIntegrationTestLifecycle {
  const { wasmNockTimes = 200, rivNockTimes = 500 } = options
  let restoreIntersectionObserver: () => void = () => {}

  return {
    prepare: () => {
      setRiveWasmUrlToLocalhostFixture()
      allowRiveOutboundNetConnectInNock()
      registerLocalhostRiveWasmNock(wasmNockTimes)
      registerLocalhostVehiclesSampleRiveNock(rivNockTimes)
      restoreIntersectionObserver = installImmediateIntersectingObserverForRive()
      installRiveAnimationFrameGuard()
    },
    teardown: async () => {
      blockRiveAnimationFrames()
      restoreIntersectionObserver()
      await flushRiveAfterTeardown({ skipAnimationFrame: true })
      restoreRiveAnimationFrameGuard()
    },
  }
}

export type FlushRiveAfterTeardownOptions = {
  /** When true, drain macrotasks only — avoids enqueueing rAF during teardown. */
  skipAnimationFrame?: boolean
}

/**
 * Drain macrotasks (+ optional rAF) after tearing down Rive-heavy UI（重复两轮）。
 * During suite teardown pass `skipAnimationFrame: true` so flush does not restart draw loops.
 */
export async function flushRiveAfterTeardown(
  options: FlushRiveAfterTeardownOptions = {},
): Promise<void> {
  const skipAnimationFrame = options.skipAnimationFrame ?? false
  for (let i = 0; i < 2; i++) {
    await new Promise<void>((resolve) => {
      setTimeout(() => {
        if (!skipAnimationFrame && typeof requestAnimationFrame === 'function') {
          requestAnimationFrame(() => {
            setTimeout(resolve, 0)
          })
        } else {
          setTimeout(resolve, 0)
        }
      }, 0)
    })
  }
}

type IntersectionObserverCallback = (
  entries: IntersectionObserverEntry[],
  observer: IntersectionObserver,
) => void

class ImmediateIntersectingObserver implements IntersectionObserver {
  readonly root: Element | Document | null = null
  readonly rootMargin = ''
  readonly thresholds: ReadonlyArray<number> = [0]

  constructor(
    private readonly callback: IntersectionObserverCallback,
    _options?: IntersectionObserverInit,
  ) {}

  observe(element: Element): void {
    queueMicrotask(() => {
      const boundingClientRect = element.getBoundingClientRect()
      const entry: IntersectionObserverEntry = {
        boundingClientRect,
        intersectionRatio: 1,
        intersectionRect: boundingClientRect,
        isIntersecting: true,
        rootBounds: null,
        target: element,
        time: typeof performance !== 'undefined' ? performance.now() : Date.now(),
      }
      this.callback([entry], this)
    })
  }

  unobserve(): void {}

  disconnect(): void {}

  takeRecords(): IntersectionObserverEntry[] {
    return []
  }
}

let savedIntersectionObserver: typeof IntersectionObserver | undefined

/**
 * Replace `globalThis.IntersectionObserver` so Rive starts rendering in jsdom.
 * @returns restore function (call in `afterEach` / `afterAll`).
 */
export function installImmediateIntersectingObserverForRive(): () => void {
  savedIntersectionObserver = globalThis.IntersectionObserver
  globalThis.IntersectionObserver = ImmediateIntersectingObserver as typeof IntersectionObserver
  return () => {
    if (savedIntersectionObserver !== undefined) {
      globalThis.IntersectionObserver = savedIntersectionObserver
    }
  }
}

/** Serves the vehicles sample `.riv` on `http://localhost` for `src` URLs used in Jest. */
export function registerLocalhostVehiclesSampleRiveNock(times = 500): void {
  nock('http://localhost')
    .get('/__fixture__/vehicles-sample.riv')
    .times(times)
    .reply(200, readVehiclesSampleRiveFixture(), { 'Content-Type': 'application/octet-stream' })
}
