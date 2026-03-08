/* eslint-env node */
/* eslint-disable no-console */
import '@testing-library/jest-dom' // jest custom assertions
import 'jest-styled-components' // adds style diffs to snapshot tests
import 'polyfills' // add polyfills
import { setupi18n } from 'uniswap/src/i18n/i18n-setup-interface'
import { logger } from 'utilities/src/logger/logger'
import 'utilities/src/logger/mocks'

import type { createPopper } from '@popperjs/core'
import { useWeb3React } from '@web3-react/core'
import failOnConsole from 'jest-fail-on-console'
import { disableNetConnect, restore as restoreNetConnect } from 'nock'
import React from 'react'
import { Readable } from 'stream'
import { toBeVisible } from 'test-utils/matchers'
import { mocked } from 'test-utils/mocked'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import * as gatingHooks from 'uniswap/src/features/gating/hooks'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { mockLocalizationContext } from 'uniswap/src/test/mocks/locale'
import { TextDecoder, TextEncoder } from 'util'

// Mock EXPO_OS environment variable
process.env.EXPO_OS = 'web'

setupi18n()

// Sets origin to the production origin, because some tests depend on this.
Object.defineProperty(globalThis, 'origin', {
  value: process.env.REACT_APP_DOMAIN || 'https://app.uniswap.org',
  configurable: true,
})

// Polyfill browser APIs (jest is a node.js environment)
window.open = jest.fn()
window.getComputedStyle = jest.fn()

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

jest.mock('state/routing/slice', () => {
  const routingSlice = jest.requireActual('state/routing/slice')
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

failOnConsole({
  shouldFailOnAssert: true,
  shouldFailOnDebug: true,
  shouldFailOnError: true,
  shouldFailOnInfo: true,
  shouldFailOnLog: true,
  shouldFailOnWarn: true,
  allowMessage: (message, type) => {
    if (type === 'error') {
      // TODO(TAM-47): remove this allowed warning once Tamagui is upgraded >= 1.100
      if (message.startsWith('[moti]: Invalid transform value.')) {
        return true
      }
    }
    return false
  },
})

jest.mock('uniswap/src/features/gating/hooks', () => {
  return {
    ...jest.genMockFromModule<typeof gatingHooks>('uniswap/src/features/gating/hooks'),
    useStatsigClientStatus: () => ({
      isStatsigLoading: false,
      isStatsigReady: true,
      isStatsigUninitialized: false,
    }),
  }
})

jest.mock('uniswap/src/features/chains/hooks/useOrderedChainIds', () => {
  return {
    useOrderedChainIds: (chainIds: UniverseChainId[]) => chainIds,
  }
})

function muteStatsigWarnings() {
  jest.spyOn(console, 'warn').mockImplementation((message, ...args) => {
    const isStatsigWarning = args.some((arg) => typeof arg === 'string' && arg.includes('Statsig'))
    if (isStatsigWarning) {
      return
    }
    logger.debug('setupTests', 'muteStatsigWarnings', message, ...args)
  })
}

const originalConsoleDebug = console.debug

beforeEach(() => {
  mocked(window.getComputedStyle).mockImplementation(() => new CSSStyleDeclaration())
  mocked(useWeb3React).mockReturnValue({
    chainId: 1,
    provider: {} as any,
  } as any)

  disableNetConnect()
  mocked(useFeatureFlag).mockReturnValue(false)

  console.debug = jest.fn((...args) => {
    if (typeof args[0] === 'string' && args[0].includes('[amplitude(Identify)')) {
      return
    }
    originalConsoleDebug(...args)
  })

  // TODO(STATSIG-MOCK): Consider replacing with a proper StatsigProvider mock
  muteStatsigWarnings()
})

afterEach(() => {
  restoreNetConnect()
})

expect.extend({
  toBeVisible,
})
