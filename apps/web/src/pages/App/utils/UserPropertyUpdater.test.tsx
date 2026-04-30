import { render, waitFor } from '@testing-library/react'
import { UserPropertyUpdater } from 'pages/App/utils/UserPropertyUpdater'
import { useAppSelector } from 'state/hooks'
import { useRouterPreference } from 'state/user/hooks'
import { useIsDarkMode } from 'theme/components/ThemeToggle'
import { useEnabledChains } from 'uniswap/src/features/chains/hooks/useEnabledChains'
import { CustomUserProperties, SharedEventName, getBrowser } from 'uniswap/src/features/telemetry/events'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { setUserProperty } from 'uniswap/src/features/telemetry/user'
import { readReactAppEnvVar } from 'utilities/src/environment/reactAppRuntimeEnv'
import { getCLS, getFCP, getFID, getLCP } from 'web-vitals'

jest.mock('state/hooks', () => ({
  ...jest.requireActual('state/hooks'),
  useAppSelector: jest.fn(),
}))
jest.mock('state/user/hooks', () => ({
  ...jest.requireActual('state/user/hooks'),
  useRouterPreference: jest.fn(),
}))
jest.mock('theme/components/ThemeToggle', () => ({
  ...jest.requireActual('theme/components/ThemeToggle'),
  useIsDarkMode: jest.fn(),
}))
jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: jest.fn(),
}))
jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))
jest.mock('uniswap/src/features/telemetry/user', () => ({
  setUserProperty: jest.fn(),
}))
jest.mock('utilities/src/environment/reactAppRuntimeEnv', () => ({
  ...jest.requireActual('utilities/src/environment/reactAppRuntimeEnv'),
  readReactAppEnvVar: jest.fn(),
}))
jest.mock('uniswap/src/features/telemetry/events', () => ({
  ...jest.requireActual('uniswap/src/features/telemetry/events'),
  getBrowser: jest.fn(),
}))
jest.mock('web-vitals', () => ({
  getCLS: jest.fn(),
  getFCP: jest.fn(),
  getFID: jest.fn(),
  getLCP: jest.fn(),
}))

describe('UserPropertyUpdater', () => {
  const originalNodeEnv = process.env.NODE_ENV
  const setNodeEnv = (value: string | undefined) => {
    ;(process.env as Record<string, string | undefined>).NODE_ENV = value
  }
  let debugSpy: jest.SpyInstance
  let rehydrated = true
  let routerPreference = 'API'
  let isDarkMode = true
  let isTestnetModeEnabled = false

  beforeEach(() => {
    jest.clearAllMocks()
    setNodeEnv('test')
    debugSpy = jest.spyOn(console, 'debug').mockImplementation(() => {})
    rehydrated = true
    routerPreference = 'API'
    isDarkMode = true
    isTestnetModeEnabled = false

    ;(useAppSelector as jest.Mock).mockImplementation(() => rehydrated)
    ;(useRouterPreference as jest.Mock).mockImplementation(() => [routerPreference])
    ;(useIsDarkMode as jest.Mock).mockImplementation(() => isDarkMode)
    ;(useEnabledChains as jest.Mock).mockImplementation(() => ({ isTestnetModeEnabled }))
    ;(getBrowser as jest.Mock).mockReturnValue('Chrome')
    ;(readReactAppEnvVar as jest.Mock).mockReturnValue('abc123')

    Object.defineProperty(window.performance, 'getEntriesByType', {
      configurable: true,
      writable: true,
      value: jest.fn().mockReturnValue([
        { name: '/static/js/main.12345678.js', transferSize: 0 } as PerformanceResourceTiming,
      ] as PerformanceEntryList),
    })

    Object.defineProperty(window.navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: {} },
    })
    Object.defineProperty(window.navigator, 'sendBeacon', {
      configurable: true,
      writable: true,
      value: jest.fn(() => true),
    })
    global.fetch = jest.fn().mockResolvedValue({ ok: true } as Response)

    ;(getCLS as jest.Mock).mockImplementation((cb) => cb({ delta: 1 }))
    ;(getFCP as jest.Mock).mockImplementation((cb) => cb({ delta: 120 }))
    ;(getFID as jest.Mock).mockImplementation((cb) => cb({ delta: 12 }))
    ;(getLCP as jest.Mock).mockImplementation((cb) => cb({ delta: 320 }))
  })

  afterEach(() => {
    debugSpy.mockRestore()
  })

  afterAll(() => {
    setNodeEnv(originalNodeEnv)
  })

  it('reports app load and web vitals with sendBeacon in development', async () => {
    setNodeEnv('development')

    render(<UserPropertyUpdater />)

    await waitFor(() => {
      expect(sendAnalyticsEvent).toHaveBeenCalledWith(SharedEventName.APP_LOADED, {
        service_worker: 'installed',
        cache: 'hit',
      })
    })

    expect(sendAnalyticsEvent).toHaveBeenCalledWith(
      SharedEventName.WEB_VITALS,
      expect.objectContaining({ service_worker: 'installed', cache: 'hit', cumulative_layout_shift: 1 }),
    )
    expect(sendAnalyticsEvent).toHaveBeenCalledWith(
      SharedEventName.WEB_VITALS,
      expect.objectContaining({ first_contentful_paint_ms: 120 }),
    )
    expect(sendAnalyticsEvent).toHaveBeenCalledWith(
      SharedEventName.WEB_VITALS,
      expect.objectContaining({ first_input_delay_ms: 12 }),
    )
    expect(sendAnalyticsEvent).toHaveBeenCalledWith(
      SharedEventName.WEB_VITALS,
      expect.objectContaining({ largest_contentful_paint_ms: 320 }),
    )

    expect(window.navigator.sendBeacon).toHaveBeenCalledTimes(4)
    expect(window.navigator.sendBeacon).toHaveBeenNthCalledWith(1, '/__dev/web-vitals', expect.any(Blob))
    expect(global.fetch).not.toHaveBeenCalled()
    expect(debugSpy).toHaveBeenCalledTimes(4)

    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.USER_AGENT, navigator.userAgent)
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.BROWSER, 'Chrome')
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.SCREEN_RESOLUTION_HEIGHT, window.screen.height)
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.SCREEN_RESOLUTION_WIDTH, window.screen.width)
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.GIT_COMMIT_HASH, 'abc123')
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.DARK_MODE, true)
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.TESTNET_MODE_ENABLED, false)
    expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.ROUTER_PREFERENCE, 'API')
  })

  it('uses fetch keepalive fallback when sendBeacon is unavailable in development', async () => {
    setNodeEnv('development')
    Object.defineProperty(window.navigator, 'sendBeacon', {
      configurable: true,
      writable: true,
      value: undefined,
    })

    render(<UserPropertyUpdater />)

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/__dev/web-vitals',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
        }),
      )
    })
    expect(debugSpy).toHaveBeenCalledTimes(4)
  })

  it('does not emit local web-vitals outside development and waits for rehydration before router property', async () => {
    setNodeEnv('test')
    rehydrated = false

    const { rerender } = render(<UserPropertyUpdater />)
    expect(setUserProperty).not.toHaveBeenCalledWith(CustomUserProperties.ROUTER_PREFERENCE, 'API')
    expect(window.navigator.sendBeacon).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()

    rehydrated = true
    routerPreference = 'CLIENT'
    rerender(<UserPropertyUpdater />)

    await waitFor(() => {
      expect(setUserProperty).toHaveBeenCalledWith(CustomUserProperties.ROUTER_PREFERENCE, 'CLIENT')
    })
    expect(window.navigator.sendBeacon).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()
    expect(debugSpy).not.toHaveBeenCalled()
  })
})
