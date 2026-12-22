/* eslint-env node */
/* eslint-disable no-console */
// Load .env.defaults first so tests use same config as local dev (see setupEnv.ts)
import 'setupEnv'
import 'jestTextEncoderPolyfill'

// 注意：无法在 setupTests 里修复「子路径模块解析」——本文件在测试包加载之后才跑。
// `packages/utilities` 等仍可能有 `./foo.js` → 物理无 `.js` 的解析问题；Jest 用自定义 resolver（见 apps/web/jest-permit2-resolver.cjs + craco jest.resolver）。
import '@testing-library/jest-dom' // jest custom assertions
import 'jest-styled-components' // adds style diffs to snapshot tests

// MOB-2826 + Tamagui Web DOM：共用 `config/jest-presets/jest/registerWebSnapshotSerializers.cjs`（require 避免 tsconfig 纳入仓库根下 .cjs）
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('../../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs')
import 'polyfills' // add polyfills — assumes browser/`jsdom` `window` (upstream contract)

// Upstream setupTests: jsdom has no ResizeObserver; production `polyfills.ts` does not shim it (browsers do).
// Intentionally on `globalThis` — Jest harness polyfill, not app CSR code (see `browserDom.ts`).
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
}

import { setupi18n } from 'uniswap/src/i18n/i18n-setup-interface'
import {
  installJestNockCompatibleFetch,
  reapplyJestNockCompatibleFetchBindings,
} from 'test-utils/jestNockCompatibleFetch'

// Apollo `HttpLink` 使用 `globalThis.fetch`；见 `jestNockCompatibleFetch` 说明。
if (!jestLiveChainNetworking()) {
  installJestNockCompatibleFetch()
}

/** 与 `useRoutingAPITrade.integration.test` 一致：仅显式跑集成时才用真实 slice + 外网。 */
function routingIntegrationLive(): boolean {
  return process.env.RUN_ROUTING_INTEGRATION === '1'
}

/** Local Anvil fork integration (position token URI, swap E2E fork gas): real TCP to `127.0.0.1:8545`. */
function anvilForkIntegrationLive(): boolean {
  return (
    process.env.RUN_SWAP_E2E_FORK_GAS === '1' ||
    process.env.RUN_POSITION_TOKEN_URI_ANVIL === '1'
  )
}

function jestLiveChainNetworking(): boolean {
  return routingIntegrationLive() || anvilForkIntegrationLive()
}

// `.env.defaults` 常设 `REACT_APP_LOCAL_ANVIL_FORK=true` 把主网指到 `127.0.0.1:8545`；Jest 默认无 Anvil，
// wagmi eth_call 会 ECONNREFUSED。非路由集成单测显式关闭，走 `jestLocalhostApiNocks` 已拦截的 RPC。
if (!jestLiveChainNetworking()) {
  const envWritable = process.env as Record<string, string | undefined>
  // 与 `REACT_APP_LOCAL_ANVIL_FORK=false` 配套：优先同源 `/api/rpc`（见 `jestLocalhostApiNocks`），避免链上读落到未 nock 的公共 RPC。
  envWritable.REACT_APP_LOCAL_ANVIL_FORK = 'false'
  envWritable.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
}

import 'utilities/src/logger/mocks'

import type { createPopper } from '@popperjs/core'
import { act, cleanup } from '@testing-library/react'
import { useWeb3React } from '@web3-react/core'
import failOnConsole from 'jest-fail-on-console'
import { activate, disableNetConnect, isActive, restore as restoreNetConnect } from 'nock'
import { installPersistentLocalhostApiNocks } from 'test-utils/jestLocalhostApiNocks'
import React from 'react'
import { flushMockedApolloMacrotasks } from 'test-utils/apolloMockFlush'
import { toBeVisible } from 'test-utils/matchers'
import { mocked } from 'test-utils/mocked'
import { clearJestErc20SymbolReadFixtures } from 'test-utils/jestErc20RpcReadFixtures'
import { clearJestTokenGraphqlFixtures } from 'test-utils/jestTokenGraphqlFixtures'
import { resetWebTestQueryClient } from 'test-utils/webTestQueryClient'
import { SharedQueryClient } from 'uniswap/src/data/apiClients/SharedQueryClient'
import { resetStatsigUnitTestClient } from 'uniswap/src/features/gating/test/primeStatsigGatesForUnitTest'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { mockLocalizationContext } from 'uniswap/src/test/mocks/locale'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'

// TanStack `notifyManager` wiring: CJS preset (same pattern as `registerWebSnapshotSerializers.cjs` above).
/* eslint-disable @typescript-eslint/no-require-imports -- Jest CJS preset; not in TS program */
const {
  flushTanStackQueryNotifyManager,
  installActWrappedRequestAnimationFrame,
  installTanStackQueryNotifyManagerAct,
} = require('../../../config/jest-presets/jest/tanstack-query-notify-manager-act.cjs')
/* eslint-enable @typescript-eslint/no-require-imports */

// TanStack `notifyManager` defaults to `setTimeout` batches outside RTL `act` → post-test macrotasks / open handles.
installTanStackQueryNotifyManagerAct(act)
installActWrappedRequestAnimationFrame(act)

// Expo platform stub for shared packages that read `process.env.EXPO_OS` under web Jest (not a DOM guard).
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
  value: readReactAppEnvVar('REACT_APP_DOMAIN') || 'https://app.uniswap.org',
  configurable: true,
})

if (typeof window === 'undefined') {
  throw new Error(
    '[setupTests] `window` is missing. Use Jest `testEnvironment: "jsdom"` (apps/web default). For Node-only suites, use a config with empty `setupFilesAfterEnv` (see `jest.craco-webpack.config.cjs`).',
  )
}

// Rive WASM in Jest: jsdom lacks Path2D; Node WebAssembly rejects jsdom Response in instantiateStreaming.
if (typeof globalThis.Path2D === 'undefined') {
  class Path2DPolyfill implements Path2D {
    addPath(_path: Path2D, _transform?: DOMMatrix2DInit): void {}
    arc(
      _x: number,
      _y: number,
      _radius: number,
      _startAngle: number,
      _endAngle: number,
      _counterclockwise?: boolean,
    ): void {}
    arcTo(_x1: number, _y1: number, _x2: number, _y2: number, _radius: number): void {}
    bezierCurveTo(
      _cp1x: number,
      _cp1y: number,
      _cp2x: number,
      _cp2y: number,
      _x: number,
      _y: number,
    ): void {}
    closePath(): void {}
    ellipse(
      _x: number,
      _y: number,
      _radiusX: number,
      _radiusY: number,
      _rotation: number,
      _startAngle: number,
      _endAngle: number,
      _counterclockwise?: boolean,
    ): void {}
    lineTo(_x: number, _y: number): void {}
    moveTo(_x: number, _y: number): void {}
    quadraticCurveTo(_cpx: number, _cpy: number, _x: number, _y: number): void {}
    rect(_x: number, _y: number, _w: number, _h: number): void {}
    roundRect(
      _x: number,
      _y: number,
      _w: number,
      _h: number,
      _radii?: number | DOMPointInit | (number | DOMPointInit)[],
    ): void {}
  }
  globalThis.Path2D = Path2DPolyfill as typeof Path2D
}
if (typeof WebAssembly !== 'undefined' && typeof WebAssembly.instantiateStreaming === 'function') {
  const originalInstantiateStreaming = WebAssembly.instantiateStreaming.bind(WebAssembly)
  WebAssembly.instantiateStreaming = async (source, importObject) => {
    try {
      return await originalInstantiateStreaming(source, importObject)
    } catch {
      const response = source instanceof Response ? source : await source
      const buffer = await response.arrayBuffer()
      const result = await WebAssembly.instantiate(buffer, importObject)
      return { module: result.module, instance: result.instance }
    }
  }
}

// Polyfill browser APIs (Jest worker runs on Node; jsdom provides `window`.)
window.open = jest.fn()
window.getComputedStyle = jest.fn()
if (typeof HTMLElement !== 'undefined' && typeof HTMLElement.prototype.scrollTo !== 'function') {
  HTMLElement.prototype.scrollTo = jest.fn()
}

// jsdom 无 IntersectionObserver；Landing 等组件在完整树单测中会抛错。
if (typeof globalThis.IntersectionObserver === 'undefined') {
  globalThis.IntersectionObserver = class IntersectionObserverPolyfill {
    readonly root: Element | Document | null = null
    readonly rootMargin = ''
    readonly thresholds: readonly number[] = []
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
  } as unknown as typeof IntersectionObserver
}

// jsdom 可能无 BroadcastChannel，或自带实现与 `addEventListener('message')` / `postMessage` 行为不一致。
// Jest 下强制使用同频道内存广播，保证 `hooks/connectionProvider` 与 `postWalletDisconnectedToPermitChannel` 可测、可投递。
const shouldInstallJestBroadcastChannelPolyfill =
  typeof window !== 'undefined' &&
  (typeof process !== 'undefined' && process.env.JEST_WORKER_ID !== undefined
    ? true
    : !('BroadcastChannel' in window))

if (shouldInstallJestBroadcastChannelPolyfill) {
  const registry = new Map<string, Set<BroadcastChannelPolyfill>>()

  class BroadcastChannelPolyfill {
    readonly name: string
    onmessage: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null
    onmessageerror: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null
    private readonly messageListeners = new Set<(ev: MessageEvent) => void>()
    private closed = false

    constructor(name: string) {
      this.name = name
      if (!registry.has(name)) {
        registry.set(name, new Set())
      }
      registry.get(name)!.add(this)
    }

    postMessage(message: unknown): void {
      if (this.closed) {
        return
      }
      const event = new MessageEvent('message', { data: message })
      const peers = registry.get(this.name)
      if (!peers) {
        return
      }
      for (const peer of peers) {
        if (peer.closed) {
          continue
        }
        if (peer.onmessage) {
          peer.onmessage.call(peer as unknown as BroadcastChannel, event)
        }
        peer.messageListeners.forEach((fn) => {
          fn.call(peer as unknown as BroadcastChannel, event)
        })
      }
    }

    addEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      _options?: boolean | AddEventListenerOptions,
    ): void {
      if (type !== 'message' || !listener) {
        return
      }
      const fn =
        typeof listener === 'function'
          ? (listener as EventListener)
          : (listener as EventListenerObject).handleEvent?.bind(listener)
      if (fn) {
        this.messageListeners.add(fn as (ev: MessageEvent) => void)
      }
    }

    removeEventListener(
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      _options?: boolean | EventListenerOptions,
    ): void {
      if (type !== 'message' || !listener) {
        return
      }
      const fn =
        typeof listener === 'function'
          ? (listener as EventListener)
          : (listener as EventListenerObject).handleEvent?.bind(listener)
      if (fn) {
        this.messageListeners.delete(fn as (ev: MessageEvent) => void)
      }
    }

    dispatchEvent(event: Event): boolean {
      if (event.type === 'message') {
        const me = event as MessageEvent
        if (this.onmessage) {
          this.onmessage.call(this as unknown as BroadcastChannel, me)
        }
        this.messageListeners.forEach((l) => {
          l(me)
        })
      }
      return true
    }

    close(): void {
      if (this.closed) {
        return
      }
      this.closed = true
      registry.get(this.name)?.delete(this)
      if (registry.get(this.name)?.size === 0) {
        registry.delete(this.name)
      }
      this.messageListeners.clear()
    }
  }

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

globalThis.matchMedia =
  globalThis.matchMedia ||
  ((query: string): MediaQueryList => {
    const match = /prefers-reduced-motion: ([a-zA-Z0-9-]+)/.exec(query)
    const noop = (): void => {}
    /** `fancy-canvas` / `lightweight-charts` call legacy `addListener`/`removeListener` on resolution queries. */
    return {
      matches: match ? match[1] === 'no-preference' : false,
      media: query,
      onchange: null,
      addListener: noop,
      removeListener: noop,
      addEventListener: noop,
      removeEventListener: noop,
      dispatchEvent: () => false,
    } as MediaQueryList
  })

// `@tamagui/select` reads `window.matchMedia` at module load; Jest/jsdom may not mirror `globalThis.matchMedia` onto `window`.
if (typeof window !== 'undefined') {
  window.matchMedia = globalThis.matchMedia as typeof window.matchMedia
}

// After `matchMedia`: `createTamagui` (via `tamagui` / `@tamagui/select`) touches media queries; SUTs may import
// `ui/src` before `AppTestProviders`, so register apps/web config here before any test module runs.
// eslint-disable-next-line @typescript-eslint/no-require-imports
require('./tamagui.config')

globalThis.performance.measure = jest.fn()
globalThis.performance.mark = jest.fn()
globalThis.React = React

jest.mock('react-native-svg', () => jest.requireActual('@tamagui/react-native-svg'))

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
  /** 与 RTK Query `useQueryState` 在「无缓存、已结束」时一致，避免 `useGetQuoteQuery` 被 stub 后 `useGetQuoteQueryState` 仍为 pending → `useRoutingAPITrade` 长期 LOADING。 */
  const settledEmptyQuoteState = () => ({
    status: 'fulfilled' as const,
    isUninitialized: false,
    isLoading: false,
    isFetching: false,
    isSuccess: false,
    isError: false,
    error: undefined,
    data: undefined,
    currentData: undefined,
    endpointName: 'getQuote' as const,
    startedTimeStamp: undefined,
    fulfilledTimeStamp: undefined,
  })
  return {
    ...routingSlice,
    useGetQuoteQuery: () => ({
      ...settledEmptyQuoteState(),
      refetch: jest.fn(),
    }),
    useGetQuoteQueryState: () => settledEmptyQuoteState(),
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

// `wagmi/connectors`：默认由 `setupTests.wagmiConnectorsStub`（在 `setupTests.ts` / `setupTests.permit2-integration.ts` 中先于本文件加载）提供轻量替身；
// 真实连接器套件见 `jest.config.wagmi-connectors-real.cjs` + `setupTests.wagmi-real.ts`（不加载 stub）。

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
 * Web3 / wagmi in Jest:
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
    const msg = typeof message === 'string' ? message : String(message)
    // Provider 外 `useConnect`：jsdom 常以 `Error` 对象调用 `console.error`（非 format 字符串），`silenceMessage`
    // 在 `allowMessage` 之前执行；与下面 `allowMessage` 分支同语义，避免未命中时仍记入 unexpected。
    if (
      methodName === 'error' &&
      (/useConnect must be used within a ConnectionProvider/.test(msg) ||
        (/Uncaught/.test(msg) && msg.includes('useConnect') && msg.includes('ConnectionProvider')))
    ) {
      return true
    }
    if (methodName === 'warn' && typeof message === 'string' && message.includes('[Statsig]')) {
      return true
    }
    // Harmless portfolio saga path when Apollo has no PortfolioBalances; do not echo or fail.
    if (methodName === 'info' && typeof message === 'string' && message.includes('No cached balances data')) {
      return true
    }
    // Rive canvas runtime in jsdom has no WebGL; expected when loading real wasm fixtures in Jest.
    if (methodName === 'log' && typeof message === 'string' && message.includes('No WebGL support')) {
      return true
    }
    return false
  },
  // Align with `jest-fail-on-console`: `allowMessage(message, methodName, context)` — second arg is the
  // patched `console` method name (`'error'` for `console.error`, `'log'` for `console.log`, …).
  allowMessage: (message, methodName) => {
    const msg = typeof message === 'string' ? message : String(message)

    if (methodName === 'log' && msg.includes('[initOpenAPI]')) {
      return true
    }

    if (methodName === 'error') {
      // TODO(TAM-47): remove this allowed warning once Tamagui is upgraded >= 1.100
      if (msg.startsWith('[moti]: Invalid transform value.')) {
        return true
      }
      // Moti/reanimated injects `jestAnimatedProps` in tests; React 17 logs unknown DOM props as errors.
      if (msg.includes('jestAnimatedProps')) {
        return true
      }
      // 故意在 Provider 外使用 `useConnect` 的 jsdom 报错见 `silenceMessage`（先于本回调执行）。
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

// `useContract` / `useSwapTaxes` / FOT detector 等走 `useEthersProvider` → wagmi `useClient` + `Web3Provider(viem transport)`。
// 与上面 `createEthersProvider` 互补：后者挡住非 wagmi 路径；此处挡住默认 Jest 里 viem http 在 jsdom 中对公链 RPC 发 XHR（否则 VirtualConsole → `jest-fail-on-console`）。
// 真实链：`RUN_ROUTING_INTEGRATION=1`（见 `jest.config.routing-integration.cjs`）+ 可选本机 `yarn anvil:mainnet` / `anvil:base` 分叉；说明见 `test-utils/jestChainEnvironment.ts`。
jest.mock('hooks/useEthersProvider', () => {
  const actual = jest.requireActual('hooks/useEthersProvider') as typeof import('hooks/useEthersProvider')
  if (process.env.RUN_ROUTING_INTEGRATION === '1') {
    return actual
  }
  return {
    ...actual,
    useEthersProvider: () => undefined,
    useEthersWeb3Provider: () => undefined,
  }
})

// 持久 nock 在 `afterEach` → `restoreNetConnect()`（`nock.restore()`）后会被卸掉，须在每例 `beforeEach` 里重装，见下方 `installPersistentLocalhostApiNocks()`。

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

function getComputedStyleFromInlineStyles(element: Element): CSSStyleDeclaration {
  const computed = new CSSStyleDeclaration()
  if (element instanceof HTMLElement) {
    const inline = element.style
    for (let i = 0; i < inline.length; i++) {
      const prop = inline.item(i)
      if (prop) {
        computed.setProperty(prop, inline.getPropertyValue(prop))
      }
    }
  }
  return computed
}

beforeEach(() => {
  mocked(window.getComputedStyle).mockImplementation((element: Element) =>
    getComputedStyleFromInlineStyles(element),
  )
  mocked(useWeb3React).mockReturnValue({
    chainId: 1,
    provider: {} as any,
  } as any)

  if (typeof localStorage !== 'undefined') {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i)
      if (k?.startsWith('uniswap-quote-cache-')) {
        localStorage.removeItem(k)
      }
    }
  }

  // `afterEach` 里 `nock.restore()` 会卸掉对 http/https 的拦截；下一用例须在禁网前重新 `activate()`，否则
  // 持久 nock（`jestLocalhostApiNocks`）不生效，外链与 `/api/rpc` 会走真实 TCP → jsdom `AggregateError`。
  if (!jestLiveChainNetworking()) {
    if (!isActive()) {
      activate()
    }
    disableNetConnect()
    reapplyJestNockCompatibleFetchBindings()
    // `afterEach` 的 `restoreNetConnect()` 会 `nock.restore()` 卸掉全部拦截器；每例禁网后重装持久桩。
    installPersistentLocalhostApiNocks()
  }

  console.debug = jest.fn((...args) => {
    if (typeof args[0] === 'string' && args[0].includes('[amplitude(Identify)')) {
      return
    }
    originalConsoleDebug(...args)
  })
})

afterEach(async () => {
  clearJestTokenGraphqlFixtures()
  clearJestErc20SymbolReadFixtures()
  // Cancel in-flight queries before RTL `cleanup()` so observers do not schedule post-unmount work
  // (aligned with `packages/uniswap/jest-setup-after-env.js`).
  if (!routingIntegrationLive()) {
    jest.useRealTimers()
  }
  SharedQueryClient.getMutationCache().clear()
  await SharedQueryClient.cancelQueries(undefined, { silent: true })
  await resetWebTestQueryClient()
  await flushTanStackQueryNotifyManager(act)
  // Unmount RTL tree before Statsig shutdown so gate hooks are not re-run on a torn-down provider.
  cleanup()
  await resetStatsigUnitTestClient()
  SharedQueryClient.clear()
  if (!jestLiveChainNetworking()) {
    restoreNetConnect()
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
