/**
 * 真实 `@rive-app/react-canvas` / `@rive-app/canvas`：
 * - wasm：`http://localhost/__fixture__/rive.wasm`（`registerLocalhostRiveWasmNock` + `jestNockCompatibleFetch`）
 * - `.riv`：`http://localhost/__fixture__/vehicles-sample.riv`
 * - `IntersectionObserver`：见 `test-utils/riveIntegrationTestEnv`
 *
 * 生产 `landing-page.riv` + `Mobile-*` 在 Jest 无静态服务；通过 `DownloadWalletCard` 的 `lightRive` / `darkRive`
 *（官方 {@link UseRiveParameters} 字段）注入与 fixture 一致的参数。
 */
import { act, fireEvent, screen, waitFor, type RenderResult } from '@testing-library/react'
import { DownloadWalletCard, type DownloadWalletCardRiveHookPatch } from 'pages/Landing/components/cards/DownloadWalletCard'
import { ThemeMode } from 'theme/components/ThemeToggle'
import {
  blockRiveAnimationFrames,
  cancelPendingRiveAnimationFrames,
  createRiveIntegrationTestLifecycle,
  flushRiveAfterTeardown,
} from 'test-utils/riveIntegrationTestEnv'
import { renderAndFlush } from 'test-utils/renderAndFlush'

/** Public sample `.riv` — artboard / animation 与 `test-utils/fixtures/vehicles-sample.riv` 一致。 */
const VEHICLE_FIXTURE_RIVE: DownloadWalletCardRiveHookPatch = {
  src: 'http://localhost/__fixture__/vehicles-sample.riv',
  artboard: 'Truck',
  animations: 'bouncing9',
}

jest.setTimeout(120_000)

async function teardownRiveUi(ui: RenderResult): Promise<void> {
  blockRiveAnimationFrames()
  ui.unmount()
  cancelPendingRiveAnimationFrames()
  await act(async () => {
    await flushRiveAfterTeardown({ skipAnimationFrame: true })
  })
}

describe('DownloadWalletCard (real Rive)', () => {
  const riveLifecycle = createRiveIntegrationTestLifecycle({
    wasmNockTimes: 400,
    rivNockTimes: 800,
  })

  beforeEach(() => {
    riveLifecycle.prepare()
  })

  afterEach(async () => {
    await riveLifecycle.teardown()
  })

  it('should render wallet link + copy and mount a real Rive canvas (fixture riv)', async () => {
    localStorage.setItem('interface_color_theme', JSON.stringify(ThemeMode.LIGHT))
    const ui = await renderAndFlush(
      <DownloadWalletCard lightRive={VEHICLE_FIXTURE_RIVE} darkRive={VEHICLE_FIXTURE_RIVE} />,
    )
    try {
      const link = screen.getByRole('link', { name: /The wallet built for swapping/i })
      expect(link).toHaveAttribute('href', 'https://wallet.uniswap.org/')
      expect(screen.getByText('Uniswap wallet')).toBeInTheDocument()

      await waitFor(
        () => {
          const canvas = document.querySelector('canvas')
          expect(canvas).toBeInstanceOf(HTMLCanvasElement)
        },
        { timeout: 90_000 },
      )
    } finally {
      await teardownRiveUi(ui)
    }
  })

  it('should show only the dark canvas when theme is dark', async () => {
    localStorage.setItem('interface_color_theme', JSON.stringify(ThemeMode.DARK))
    const ui = await renderAndFlush(
      <DownloadWalletCard lightRive={VEHICLE_FIXTURE_RIVE} darkRive={VEHICLE_FIXTURE_RIVE} />,
    )
    try {
      // 与 light 用例一致：先做一次同步 DOM 读，给 WASM / runtime 一帧时间，避免仅 `waitFor(canvas)` 时序下过窄。
      expect(screen.getByRole('link', { name: /The wallet built for swapping/i })).toBeInTheDocument()

      await waitFor(
        () => {
          expect(document.querySelectorAll('canvas')).toHaveLength(1)
        },
        { timeout: 90_000 },
      )
    } finally {
      await teardownRiveUi(ui)
    }
  })

  it('should handle mouse enter on the visible canvas without throwing after Rive mounts', async () => {
    localStorage.setItem('interface_color_theme', JSON.stringify(ThemeMode.LIGHT))
    const ui = await renderAndFlush(
      <DownloadWalletCard lightRive={VEHICLE_FIXTURE_RIVE} darkRive={VEHICLE_FIXTURE_RIVE} />,
    )
    try {
      await waitFor(
        () => {
          expect(document.querySelector('canvas')).toBeInstanceOf(HTMLCanvasElement)
        },
        { timeout: 90_000 },
      )

      const canvas = document.querySelector('canvas')
      expect(canvas).toBeTruthy()
      expect(() => fireEvent.mouseEnter(canvas as HTMLCanvasElement)).not.toThrow()
      expect(canvas).toBeInTheDocument()
    } finally {
      await teardownRiveUi(ui)
    }
  })
})
