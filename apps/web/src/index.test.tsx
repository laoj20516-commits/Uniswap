/**
 * 覆盖 `indexEntryPreamble` 与 `indexRoot` 中与生产 `index.tsx` 等价的路径。
 * 勿 `import 'index'`：入口会执行 `createRoot` / `unregisterServiceWorker` 等副作用。
 * 除 `@rive-app/react-canvas` 外不用 `jest.mock` 伪造业务模块；Landing 卡片在 jsdom 会拉 CDN WASM 并触发 jest-fail-on-console。
 */
jest.mock('@rive-app/react-canvas', () => {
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
import { configureInterfaceEntryPreamble } from 'indexEntryPreamble'
import { InterfaceApplicationRoot } from 'indexRoot'
import Web3Provider from 'components/Web3Provider'
import type { ReactNode } from 'react'
import { StrictMode } from 'react'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { installStatsigFetchStub } from 'test-utils/statsigTestNetwork'

const envRecord = process.env as Record<string, string | undefined>

function stubLocation(
  partial: {
    protocol: string
    hostname: string
    port: string
    href: string
    replace?: (url: string) => void
  },
  run: () => void,
): string[] {
  const replaceCalls: string[] = []
  const stub = {
    ...partial,
    replace: partial.replace ?? ((url: string) => replaceCalls.push(url)),
  }
  const original = window.location
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: stub as Location,
  })
  try {
    run()
  } finally {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: original,
    })
  }
  return replaceCalls
}

describe('configureInterfaceEntryPreamble (index.tsx)', () => {
  const savedNodeEnv = envRecord.NODE_ENV
  let savedEthereum: typeof window.ethereum

  beforeEach(() => {
    savedEthereum = window.ethereum
  })

  afterEach(() => {
    if (savedEthereum === undefined) {
      Reflect.deleteProperty(window, 'ethereum')
    } else {
      window.ethereum = savedEthereum
    }
    if (savedNodeEnv === undefined) {
      delete envRecord.NODE_ENV
    } else {
      envRecord.NODE_ENV = savedNodeEnv
    }
    cleanup()
  })

  it('should set autoRefreshOnNetworkChange to false when window.ethereum is present', () => {
    window.ethereum = { autoRefreshOnNetworkChange: true } as unknown as NonNullable<typeof window.ethereum>
    configureInterfaceEntryPreamble()
    expect(
      (window.ethereum as unknown as { autoRefreshOnNetworkChange: boolean }).autoRefreshOnNetworkChange,
    ).toBe(false)
  })

  it('should not throw when window.ethereum is absent', () => {
    Reflect.deleteProperty(window, 'ethereum')
    expect(() => configureInterfaceEntryPreamble()).not.toThrow()
  })

  it('should redirect to http when NODE_ENV is development, https, localhost:3000', () => {
    envRecord.NODE_ENV = 'development'
    const calls = stubLocation(
      {
        protocol: 'https:',
        hostname: 'localhost',
        port: '3000',
        href: 'https://localhost:3000/swap',
      },
      () => configureInterfaceEntryPreamble(),
    )
    expect(calls).toEqual(['http://localhost:3000/swap'])
  })

  it('should redirect to http for 127.0.0.1:3000 under https in development', () => {
    envRecord.NODE_ENV = 'development'
    const calls = stubLocation(
      {
        protocol: 'https:',
        hostname: '127.0.0.1',
        port: '3000',
        href: 'https://127.0.0.1:3000/',
      },
      () => configureInterfaceEntryPreamble(),
    )
    expect(calls).toEqual(['http://127.0.0.1:3000/'])
  })

  it('should not redirect when port is not 3000', () => {
    envRecord.NODE_ENV = 'development'
    const calls = stubLocation(
      {
        protocol: 'https:',
        hostname: 'localhost',
        port: '3001',
        href: 'https://localhost:3001/',
      },
      () => configureInterfaceEntryPreamble(),
    )
    expect(calls).toEqual([])
  })

  it('should not redirect when protocol is http', () => {
    envRecord.NODE_ENV = 'development'
    const calls = stubLocation(
      {
        protocol: 'http:',
        hostname: 'localhost',
        port: '3000',
        href: 'http://localhost:3000/',
      },
      () => configureInterfaceEntryPreamble(),
    )
    expect(calls).toEqual([])
  })

  it('should not redirect when NODE_ENV is not development', () => {
    envRecord.NODE_ENV = 'production'
    const calls = stubLocation(
      {
        protocol: 'https:',
        hostname: 'localhost',
        port: '3000',
        href: 'https://localhost:3000/',
      },
      () => configureInterfaceEntryPreamble(),
    )
    expect(calls).toEqual([])
  })

  it('should suppress recoverable graphql subscription interruption from window error', () => {
    const event = new ErrorEvent('error', {
      message: 'Connection interrupted while trying to subscribe',
      error: new Error('Connection interrupted while trying to subscribe'),
      cancelable: true,
    })
    const preventedBefore = event.defaultPrevented
    configureInterfaceEntryPreamble()
    window.dispatchEvent(event)
    expect(preventedBefore).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })

  it('should suppress recoverable graphql subscription interruption from unhandled rejection', () => {
    const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', {
      value: new Error('Connection interrupted while trying to subscribe'),
      configurable: true,
    })
    const preventedBefore = event.defaultPrevented
    configureInterfaceEntryPreamble()
    window.dispatchEvent(event)
    expect(preventedBefore).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })

  it('should not suppress non-recoverable unhandled rejection', () => {
    const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', {
      value: new Error('coinbase unauthorized probe without ws recoverable marker'),
      configurable: true,
    })
    const preventedBefore = event.defaultPrevented
    configureInterfaceEntryPreamble()
    window.dispatchEvent(event)
    expect(preventedBefore).toBe(false)
    expect(event.defaultPrevented).toBe(false)
  })

  it('should suppress wallet user-rejected (4001) unhandled rejection noise', () => {
    const event = new Event('unhandledrejection', { cancelable: true }) as PromiseRejectionEvent
    Object.defineProperty(event, 'reason', {
      value: { code: 4001, message: 'Request rejected' },
      configurable: true,
    })
    const preventedBefore = event.defaultPrevented
    configureInterfaceEntryPreamble()
    window.dispatchEvent(event)
    expect(preventedBefore).toBe(false)
    expect(event.defaultPrevented).toBe(true)
  })
})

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
