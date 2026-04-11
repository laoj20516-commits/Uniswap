/* eslint-env node */
/* eslint-disable no-console */
// Load .env.defaults first so tests use same config as local dev (see setupEnv.ts)
import 'setupEnv'

// 注意：无法在 setupTests 里修复「子路径模块解析」——本文件在测试包加载之后才跑。
// permit2-sdk 里 `export * from './signatureTransfer.js'` 在 Jest 里 request 仅为 `./signatureTransfer.js`，
// moduleNameMapper 匹配不到（没有包路径），需用自定义 resolver（见 apps/web/jest-permit2-resolver.cjs + craco jest.resolver）。
import '@testing-library/jest-dom' // jest custom assertions
import 'jest-styled-components' // adds style diffs to snapshot tests
import 'polyfills' // add polyfills
import { setupi18n } from 'uniswap/src/i18n/i18n-setup-interface'

/** 与 `useRoutingAPITrade.integration.test` 一致：仅显式跑集成时才用真实 slice + 外网。 */
function routingIntegrationLive(): boolean {
  return process.env.RUN_ROUTING_INTEGRATION === '1'
}
import 'utilities/src/logger/mocks'

import type { createPopper } from '@popperjs/core'
import { act, cleanup } from '@testing-library/react'
import { useWeb3React } from '@web3-react/core'
import failOnConsole from 'jest-fail-on-console'
import { disableNetConnect, restore as restoreNetConnect } from 'nock'
import { installPersistentLocalhostApiNocks } from 'test-utils/jestLocalhostApiNocks'
import React from 'react'
import { Readable } from 'stream'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { toBeVisible } from 'test-utils/matchers'
import { mocked } from 'test-utils/mocked'
import { resetWebTestQueryClient } from 'test-utils/webTestQueryClient'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { mockLocalizationContext } from 'uniswap/src/test/mocks/locale'
import { TextDecoder, TextEncoder } from 'util'

// Mock EXPO_OS environment variable
process.env.EXPO_OS = 'web'

// Fallbacks only when .env.defaults was not loaded (e.g. CI without the file); otherwise use real config from .env.defaults
const env = process.env as Record<string, string | undefined>
if (env['REACT_APP_UNISWAP_GATEWAY_DNS'] === undefined) {
  env['REACT_APP_UNISWAP_GATEWAY_DNS'] = '/api'
}
if (env['REACT_APP_WALLET_CONNECT_PROJECT_ID'] === undefined) {
  env['REACT_APP_WALLET_CONNECT_PROJECT_ID'] = 'test-project-id'
}

setupi18n()

// Sets origin to the production origin, because some tests depend on this.
Object.defineProperty(globalThis, 'origin', {
  value: process.env.REACT_APP_DOMAIN || 'https://app.uniswap.org',
  configurable: true,
})

// Polyfill browser APIs (jest is a node.js environment)
window.open = jest.fn()
window.getComputedStyle = jest.fn()

// jsdom 无 BroadcastChannel；`broadcastChannel.ts` 在 import 时会 `new SafeBroadcastChannel` 并否则打 logger.warn。
if (typeof window !== 'undefined' && !('BroadcastChannel' in window)) {
  class BroadcastChannelPolyfill {
    readonly name: string
    onmessage: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null
    onmessageerror: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null
    constructor(name: string) {
      this.name = name
    }
    postMessage(_message: unknown): void {}
    close(): void {}
    addEventListener(): void {}
    removeEventListener(): void {}
    dispatchEvent(): boolean {
      return true
    }
  }
  /** DOM `BroadcastChannel` constructor shape; polyfill instance is structurally compatible for tests. */
  const BC = BroadcastChannelPolyfill as {
    new (name: string): BroadcastChannel
    prototype: BroadcastChannel
  }
  Object.defineProperty(window, 'BroadcastChannel', { value: BC, writable: true, configurable: true })
  Object.defineProperty(globalThis, 'BroadcastChannel', { value: BC, writable: true, configurable: true })
}
if (typeof globalThis.requestIdleCallback === 'undefined') {
  const globalForIdle = globalThis as GlobalThisWithOptionalIdleScheduling
  globalForIdle.requestIdleCallback = (callback: IdleRequestCallback, _options?: IdleRequestOptions) => {
    const handle = setTimeout(callback, 0)
    // Node returns a `Timeout` with `.unref()`; DOM typings use `number` — only call unref on object handles.
    if (typeof handle === 'object' && handle !== null && 'unref' in handle) {
      const nodeTimer = handle as NodeJS.Timeout
      nodeTimer.unref?.()
    }
    return handle as number
  }
  globalForIdle.cancelIdleCallback = (id: number) => {
    clearTimeout(id)
  }
}

if (typeof globalThis.TextEncoder === 'undefined') {
  globalThis.ReadableStream = Readable as unknown as typeof globalThis.ReadableStream
  globalThis.TextEncoder = TextEncoder as any
  globalThis.TextDecoder = TextDecoder as any
}

globalThis.matchMedia =
  globalThis.matchMedia ||
  ((query) => {
    const match = /prefers-reduced-motion: ([a-zA-Z0-9-]+)/.exec(query)
    return {
      matches: match ? match[1] === 'no-preference' : false,
      addListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }
  })

globalThis.performance.measure = jest.fn()
globalThis.performance.mark = jest.fn()
globalThis.React = React

jest.mock('react-native-svg', () => require('@tamagui/react-native-svg'))

jest.mock('@popperjs/core', () => {
  const core = jest.requireActual('@popperjs/core')
  return {
    ...core,
    createPopper: (...args: Parameters<typeof createPopper>) => {
      const [referenceElement, popperElement, options = {}] = args

      options?.modifiers?.push({
        name: 'synchronousUpdate',
        enabled: true,
        phase: 'beforeMain',
        effect: (state) => {
          state.instance.update = () => {
            state.instance.forceUpdate()
            return Promise.resolve(state.instance.state)
          }
        },
      })

      return core.createPopper(referenceElement, popperElement, options)
    },
  }
})

jest.mock('uniswap/src/features/language/LocalizationContext', () => mockLocalizationContext({}))

// 保证 getQuicknodeEndpointUrl 在测试中返回有效 URL（Jest 下 env 常为空，否则会得到 https://.quiknode.pro/...）
jest.mock('uniswap/src/config', () => {
  const actual = jest.requireActual('uniswap/src/config')
  return {
    ...actual,
    config: {
      ...actual.config,
      apiBaseUrlOverride: '',
      quicknodeEndpointName: 'test-endpoint',
      quicknodeEndpointToken: 'test-token',
    },
  }
})

jest.mock('@web3-react/core', () => {
  const web3React = jest.requireActual('@web3-react/core')
  const { Empty } = jest.requireActual('@web3-react/empty')
  return {
    ...web3React,
    initializeConnector: () =>
      web3React.initializeConnector(
        (actions: Parameters<typeof web3React.initializeConnector>[0]) => new Empty(actions),
      ),
    useWeb3React: jest.fn(),
  }
})

// 仅 RUN_ROUTING_INTEGRATION=1 时使用真实 slice，便于 quote 集成测试（避免被默认 mock 吃掉）
jest.mock('state/routing/slice', () => {
  const routingSlice = jest.requireActual('state/routing/slice')
  if (process.env.RUN_ROUTING_INTEGRATION === '1') {
    return routingSlice
  }
  return {
    ...routingSlice,
    useGetQuoteQuery: () => ({
      isError: false,
      data: undefined,
      error: undefined,
      currentData: undefined,
    }),
  }
})

jest.mock('state/routing/quickRouteSlice', () => {
  const quickRouteSlice = jest.requireActual('state/routing/quickRouteSlice')
  return {
    ...quickRouteSlice,
    useGetQuickRouteQuery: () => ({
      isError: false,
      data: undefined,
      error: undefined,
      currentData: undefined,
    }),
  }
})

// Avoid loading WalletConnect/node-fetch/whatwg-url chain in Node (getPrototypeOf fails); keep store/sagas real.
// Stubs mirror @wagmi/core `injected` `getProvider` / `isAuthorized` (window.ethereum + eth_accounts), not opaque jest.fn().
jest.mock('wagmi/connectors', () => {
  const {
    jestInjectedConnector,
    jestWalletConnectConnector,
    jestCoinbaseWalletConnector,
    jestSafeConnector,
    jestMockConnector,
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- jest.mock factory; path resolved like other test-utils requires
  } = require('./test-utils/jestWagmiConnectorStub')
  return {
    injected: jestInjectedConnector,
    walletConnect: jestWalletConnectConnector,
    coinbaseWallet: jestCoinbaseWalletConnector,
    safe: jestSafeConnector,
    mock: jestMockConnector,
  }
})

jest.mock('@reown/appkit-controllers', () => ({
  ThemeController: {
    setThemeVariables: jest.fn(),
    setThemeMode: jest.fn(),
    state: {},
    subscribe: jest.fn(() => jest.fn()),
    getSnapshot: jest.fn(() => ({
      themeVariables: {},
      themeMode: 'dark',
      w3mThemeVariables: undefined,
    })),
  },
}))

/**
 * Web3 / wagmi in Jest (same spirit as `wagmi/connectors` stub above):
 * - Do not `jest.mock('wagmi', () => ({ ...requireActual('wagmi'), useConnectorClient: ... }))`: lazy factory hits
 *   wagmi ↔ `hooks/useConnect` circular init (`_useConnect` TDZ).
 * - Do not top-level `import 'wagmi'` here: pulls viem early and can break mock order.
 * - `test-utils/render` skips `Web3ProviderUpdater` when `isTestEnv()` unless `render(..., { web3Updater: true })`
 *   (see `components/Web3Provider/index.test.tsx` + mocked `useEthersWeb3Provider`).
 * - `package.json` → `jest.moduleNameMapper` entries for `hooks/…` must use `^…$` anchors (see `.cursor/rules/writing-tests.mdc`);
 *   unanchored `hooks/useConnect` matches `wagmi/.../hooks/useConnect.js` and breaks wagmi’s real `useConnect` in tests.
 *
 * `src/sideEffects.ts` is the production bundle side-effect entry; Jest uses this file as the global harness instead.
 */

// Avoid loading @solana/spl-token (pulls node-fetch -> whatwg-url; getPrototypeOf(undefined) in Node/Jest). Stub so tests can load useConnect/render.
jest.mock('@solana/web3.js', () => {
  class MockPublicKey {
    constructor(_addr?: string) {}
    toString() {
      return 'mock-public-key'
    }
  }
  class MockConnection {
    getParsedTokenAccountsByOwner() {
      return Promise.resolve({ value: [] })
    }
  }
  class MockTransaction {}
  return {
    PublicKey: MockPublicKey,
    Connection: MockConnection,
    Transaction: MockTransaction,
  }
})
jest.mock('@solana/spl-token', () => ({
  createApproveInstruction: jest.fn(() => ({})),
}))

failOnConsole({
  shouldFailOnAssert: true,
  shouldFailOnDebug: true,
  shouldFailOnError: true,
  shouldFailOnInfo: true,
  shouldFailOnLog: true,
  shouldFailOnWarn: true,
  // `jest-fail-on-console` reassigns `console.warn` in its own `beforeEach`, so a module-level `spyOn(console.warn)`
  // is overwritten every test. Silence here so Statsig SDK multi-instance warnings do not fail the suite.
  silenceMessage: (message, methodName) => {
    if (methodName === 'warn' && typeof message === 'string' && message.includes('[Statsig]')) {
      return true
    }
    // Harmless portfolio saga path when Apollo has no PortfolioBalances; do not echo or fail.
    if (methodName === 'info' && typeof message === 'string' && message.includes('No cached balances data')) {
      return true
    }
    return false
  },
  allowMessage: (message, type) => {
    if (type === 'log' && message.includes('[initOpenAPI]')) {
      return true
    }
    if (type === 'error') {
      // TODO(TAM-47): remove this allowed warning once Tamagui is upgraded >= 1.100
      if (message.startsWith('[moti]: Invalid transform value.')) {
        return true
      }
      // Moti/reanimated injects `jestAnimatedProps` in tests; React 17 logs unknown DOM props as errors.
      if (typeof message === 'string' && message.includes('jestAnimatedProps')) {
        return true
      }
    }
    return false
  },
})

// `initOpenAPI` runs as a side effect when TradingApiClient is imported (e.g. store → migrations tests).
// Filter before the failOnConsole wrapper so tests stay quiet and policy stays consistent.
const consoleLogAfterFailOnConsole = console.log.bind(console)
jest.spyOn(console, 'log').mockImplementation((first?: unknown, ...rest: unknown[]) => {
  if (typeof first === 'string' && first.includes('[initOpenAPI]')) {
    return
  }
  consoleLogAfterFailOnConsole(first as never, ...(rest as never[]))
})

jest.mock('uniswap/src/features/chains/hooks/useOrderedChainIds', () => {
  return {
    useOrderedChainIds: (chainIds: UniverseChainId[]) => chainIds,
  }
})

// 禁网时避免 ethers `JsonRpcProvider` / viem `http()` 对公链 RPC 发真实请求（否则 jsdom 刷 `AggregateError`）。
// `RUN_ROUTING_INTEGRATION=1` 与 `disableNetConnect()` 跳过一致，集成跑法仍可走真实栈。
jest.mock('uniswap/src/features/providers/createEthersProvider', () => {
  const actual = jest.requireActual(
    'uniswap/src/features/providers/createEthersProvider',
  ) as typeof import('uniswap/src/features/providers/createEthersProvider')
  return {
    ...actual,
    createEthersProvider: (
      ...args: Parameters<typeof actual.createEthersProvider>
    ): ReturnType<typeof actual.createEthersProvider> =>
      process.env.RUN_ROUTING_INTEGRATION === '1' ? actual.createEthersProvider(...args) : null,
  }
})

jest.mock('uniswap/src/features/ens/createEnsPublicClient', () => {
  const actual = jest.requireActual(
    'uniswap/src/features/ens/createEnsPublicClient',
  ) as typeof import('uniswap/src/features/ens/createEnsPublicClient')
  return {
    ...actual,
    createMainnetEnsPublicClient: (): ReturnType<typeof actual.createMainnetEnsPublicClient> =>
      process.env.RUN_ROUTING_INTEGRATION === '1' ? actual.createMainnetEnsPublicClient() : null,
  }
})

// 全局本地 API 桩：与 `disableNetConnect()` 配套；单 suite 专用 URL 见 `test-utils/jestLocalhostApiNocks.ts` 文档。
if (!routingIntegrationLive()) {
  installPersistentLocalhostApiNocks()
}

const originalConsoleDebug = console.debug

/** 冲刷两轮 macrotask；`setImmediate` 在部分 Jest/jsdom 组合下不可用，故回退 `setTimeout(0)`。 */
function flushMacroTasks(): Promise<void> {
  const schedule =
    typeof globalThis.setImmediate === 'function'
      ? (fn: () => void) => {
          globalThis.setImmediate(fn)
        }
      : (fn: () => void) => {
          setTimeout(fn, 0)
        }
  return new Promise((resolve) => {
    schedule(() => {
      schedule(() => {
        resolve()
      })
    })
  })
}

beforeEach(() => {
  mocked(window.getComputedStyle).mockImplementation(() => new CSSStyleDeclaration())
  mocked(useWeb3React).mockReturnValue({
    chainId: 1,
    provider: {} as any,
  } as any)

  if (!routingIntegrationLive()) {disableNetConnect()}

  console.debug = jest.fn((...args) => {
    if (typeof args[0] === 'string' && args[0].includes('[amplitude(Identify)')) {
      return
    }
    originalConsoleDebug(...args)
  })
})

afterEach(async () => {
  cleanup()
  await resetWebTestQueryClient()
  if (!routingIntegrationLive()) {
    restoreNetConnect()
  }
  // 避免个别用例 `useFakeTimers` 泄漏到同 worker 后续文件（与 testing 基线一致）。
  if (!routingIntegrationLive()) {
    jest.useRealTimers()
  }
  console.debug = originalConsoleDebug
  // Drain React microtasks after teardown (matches `packages/utilities/jest-setup.js` pattern).
  await act(async () => {
    await Promise.resolve()
  })
  await flushMacroTasks()
  await flushMockedApolloMacrotasks()
})

expect.extend({
  toBeVisible,
})
