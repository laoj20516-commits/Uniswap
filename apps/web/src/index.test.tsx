/**
 * 覆盖 `indexRoot` 与生产 `index.tsx` 等价的路径；`indexEntryPreamble` 见 `indexEntryPreamble.test.ts`。
 * 勿 `import 'index'`：入口会执行 `createRoot` / `unregisterServiceWorker` 等副作用。
 * 除 `@rive-app/react-canvas` 外不用 `jest.mock` 伪造业务模块；Landing 卡片在 jsdom 会拉 CDN WASM 并触发 jest-fail-on-console。
 */
jest.mock('@rive-app/react-canvas', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factory hoisting
  const noop = require('utilities/src/react/noop').default
  class Layout {
    constructor(_opts?: unknown) {}
  }
  const Fit = { Contain: 'Contain' }
  const Alignment = { BottomCenter: 'BottomCenter', CenterRight: 'CenterRight' }
  return {
    __esModule: true,
    Layout,
    Fit,
    Alignment,
    useRive: () => ({ rive: null, RiveComponent: noop }),
    RuntimeLoader: {
      setWasmUrl: jest.fn(),
      loadRuntime: jest.fn().mockResolvedValue(undefined),
    },
  }
})

import { cleanup, render, waitFor } from '@testing-library/react'
import { InterfaceApplicationRoot } from 'indexRoot'
import Web3Provider from 'components/Web3Provider'
import type { ReactNode } from 'react'
import { StrictMode } from 'react'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { installStatsigFetchStub } from 'test-utils/statsigTestNetwork'

describe('InterfaceApplicationRoot (index.tsx root tree)', () => {
  /** 用 `fetch` 包装桩 Statsig，避免 `installStatsigNock` 的 `nock.cleanAll()` 清掉 `installPersistentLocalhostApiNocks` 等全局桩。 */
  let restoreStatsigFetch: (() => void) | undefined

  beforeEach(() => {
    restoreStatsigFetch = installStatsigFetchStub()
  })

  afterEach(() => {
    restoreStatsigFetch?.()
    restoreStatsigFetch = undefined
    cleanup()
  })

  it('should render Web3Provider outside StrictMode (same composition as production entry)', () => {
    const tree = InterfaceApplicationRoot()
    expect(tree.type).toBe(Web3Provider)
    const inner = (tree.props as { children?: ReactNode }).children
    expect(inner).toBeDefined()
    expect((inner as { type?: unknown }).type).toBe(StrictMode)
  })

  it('should mount the full root tree and expose canonical link from Updaters', async () => {
    render(<InterfaceApplicationRoot />)
    await flushProviderAsyncState()
    await waitFor(
      () => {
        // Helmet 将 canonical 挂在 `document.head`，不在 RTL `container` 内。
        expect(document.querySelector('link[rel="canonical"]')).toBeInTheDocument()
      },
      { timeout: 30_000 },
    )
  }, 35_000)
})
