/**
 * {@link indexEntryPreamble}：纯函数与 `configureInterfaceEntryPreamble` 的 jsdom 行为。
 * 不 `jest.mock` 业务依赖（`matchRecoverableWsInterruptionError`、`sendAnalyticsEvent` 等走真实模块图；Jest 下 `isTestEnv()` 为 true，不会发 telemetry）。
 */
import {
  configureInterfaceEntryPreamble,
  extractUnhandledRejectionTelemetry,
  serializeUnknownReasonForDev,
  shouldShowDevOverlayRuntimeError,
} from 'indexEntryPreamble'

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

describe('serializeUnknownReasonForDev', () => {
  it('should format Error instances with name, message, and stack', () => {
    const err = new Error('boom')
    err.stack = 'Error: boom\n  at test.ts:1:1'
    expect(serializeUnknownReasonForDev(err)).toContain('Error: boom')
    expect(serializeUnknownReasonForDev(err)).toContain('at test.ts')
  })

  it('should stringify null and undefined', () => {
    expect(serializeUnknownReasonForDev(null)).toBe('null')
    expect(serializeUnknownReasonForDev(undefined)).toBe('undefined')
  })

  it('should stringify primitives', () => {
    expect(serializeUnknownReasonForDev('x')).toBe('x')
    expect(serializeUnknownReasonForDev(42)).toBe('42')
    expect(serializeUnknownReasonForDev(true)).toBe('true')
    expect(serializeUnknownReasonForDev(BigInt(7))).toBe('7')
  })

  it('should prefer shortMessage and message on plain objects', () => {
    expect(serializeUnknownReasonForDev({ shortMessage: 'a', message: 'b' })).toBe('a | b')
    expect(serializeUnknownReasonForDev({ message: 'only' })).toBe('only')
  })

  it('should JSON.stringify plain objects when no message fields', () => {
    expect(serializeUnknownReasonForDev({ a: 1 })).toBe('{"a":1}')
  })

  it('should fall back to Object.prototype.toString when JSON.stringify throws', () => {
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(serializeUnknownReasonForDev(circular)).toBe('[object Object]')
  })
})

describe('extractUnhandledRejectionTelemetry', () => {
  it('should classify Coinbase 4100 as external_wallet_noise / coinbase_unauthorized_probe_4100', () => {
    const t = extractUnhandledRejectionTelemetry({ code: 4100, message: 'nope' })
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('coinbase_unauthorized_probe_4100')
    expect(t.code).toBe(4100)
    expect(t.fingerprint).toContain('4100')
  })

  it('should classify eth_requestAccounts probe message as external_wallet_noise', () => {
    const t = extractUnhandledRejectionTelemetry({
      message: "Must call 'eth_requestAccounts' before other methods",
    })
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('coinbase_unauthorized_probe_4100')
  })

  it('should classify user rejected 4001 as external_wallet_noise', () => {
    const t = extractUnhandledRejectionTelemetry({ code: 4001, message: 'Request rejected' })
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('wallet_user_rejected_4001')
  })

  it('should classify WalletConnect proposal expired as external_wallet_noise', () => {
    const t = extractUnhandledRejectionTelemetry(new Error('Proposal expired'))
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('walletconnect_proposal_expired')
  })

  it('should classify preferred account types message as external_wallet_noise', () => {
    const t = extractUnhandledRejectionTelemetry({ message: 'Preferred account types probe' })
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('wallet_preferred_account_types_probe')
  })

  it('should classify connection closed with wallet provider mention as external_wallet_noise', () => {
    const t = extractUnhandledRejectionTelemetry({
      message: 'ERR_CONNECTION_CLOSED coinbase wallet-sdk',
    })
    expect(t.errorKind).toBe('external_wallet_noise')
    expect(t.errorSubkind).toBe('wallet_provider_connection_closed')
  })

  it('should treat connection closed without wallet context as application_fault_candidate', () => {
    const t = extractUnhandledRejectionTelemetry({ message: 'ERR_CONNECTION_CLOSED generic' })
    expect(t.errorKind).toBe('application_fault_candidate')
    expect(t.errorSubkind).toBe('generic_unhandled_rejection')
  })

  it('should coerce string numeric code and include errorName for Error instances', () => {
    const t = extractUnhandledRejectionTelemetry({ code: '4001', message: 'Request rejected' })
    expect(t.code).toBe(4001)
    expect(t.errorKind).toBe('external_wallet_noise')
    const err = new RangeError('out')
    const t2 = extractUnhandledRejectionTelemetry(err)
    expect(t2.errorName).toBe('RangeError')
    expect(t2.errorSubkind).toBe('generic_unhandled_rejection')
  })

  it('should produce a stable summary capped at 512 characters', () => {
    const long = 'x'.repeat(600)
    const t = extractUnhandledRejectionTelemetry({ message: long })
    expect(t.summary.length).toBe(512)
  })

  it('should use Unknown promise rejection when reason is undefined', () => {
    const t = extractUnhandledRejectionTelemetry(undefined)
    expect(t.summary).toBe('Unknown promise rejection')
  })

  it('should include String(reason) for empty plain objects', () => {
    const t = extractUnhandledRejectionTelemetry({})
    expect(t.summary).toBe('[object Object]')
  })
})

describe('shouldShowDevOverlayRuntimeError', () => {
  it('should hide WalletConnect relay subscribe interruption', () => {
    expect(shouldShowDevOverlayRuntimeError(new Error('Connection interrupted while trying to subscribe'))).toBe(false)
  })

  it('should hide WalletConnect relay WebSocket failures', () => {
    expect(
      shouldShowDevOverlayRuntimeError(
        new Error("WebSocket connection failed for host: wss://relay.walletconnect.org"),
      ),
    ).toBe(false)
  })

  it('should hide WalletConnect lifecycle rejections', () => {
    expect(shouldShowDevOverlayRuntimeError(new Error('Proposal expired'))).toBe(false)
  })

  it('should hide wallet user-rejected noise', () => {
    expect(shouldShowDevOverlayRuntimeError(new Error('Request rejected'))).toBe(false)
  })

  it('should show application errors', () => {
    expect(shouldShowDevOverlayRuntimeError(new TypeError('Cannot read properties of undefined'))).toBe(true)
  })

  it('should hide AppKit wallet-list fetch failures when api.web3modal.org is unreachable', () => {
    const error = createFetchFailure('Failed to fetch', [
      'at window.fetch (https://syncnode.tail99c1b6.ts.net:10000/static/js/bundle.js:205649:20)',
      'at Object.fetchWallets (https://syncnode.tail99c1b6.ts.net:10000/static/js/bundle.js:17848:69742)',
      'at Object.fetchWalletsByPage (https://syncnode.tail99c1b6.ts.net:10000/static/js/bundle.js:17848:71175)',
      'at Gr.initialFetch (https://syncnode.tail99c1b6.ts.net:10000/static/js/bundle.js:20931:107)',
    ])

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(false)
    expect(extractUnhandledRejectionTelemetry(error).errorSubkind).toBe('appkit_api_fetch_failed')
  })

  it('should hide AppKit fetch failures with Safari wording', () => {
    const error = createFetchFailure('Load failed', ['fetchWallets@https://example.test/static/js/main.js:1:2'])

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(false)
  })

  it('should show fetch failures that do not come from AppKit', () => {
    const error = createFetchFailure('Failed to fetch', [
      'at loadPools (https://example.test/static/js/bundle.js:1:2)',
    ])

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(true)
    expect(extractUnhandledRejectionTelemetry(error).errorSubkind).toBe('generic_unhandled_rejection')
  })

  it('should show non-network errors thrown inside AppKit wallet fetching', () => {
    const error = createFetchFailure('Cannot read properties of undefined', ['at Object.fetchWallets (x.js:1:2)'])

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(true)
  })

  it('should hide MetaMask connect failures thrown from the extension inpage script', () => {
    const error = new Error('Failed to connect to MetaMask')
    error.stack = [
      'i: Failed to connect to MetaMask',
      '    at Object.connect (chrome-extension://nkbihfbeogaeaoehlefnkodbefgpgknn/scripts/inpage.js:9:5362)',
    ].join('\n')

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(false)
    expect(extractUnhandledRejectionTelemetry(error).errorSubkind).toBe('injected_wallet_connect_failed')
  })

  it('should hide injected wallet connect failures by message alone', () => {
    expect(shouldShowDevOverlayRuntimeError(new Error('Failed to connect to Coinbase Wallet'))).toBe(false)
  })

  it('should hide errors originating from a Firefox extension inpage script', () => {
    const error = new Error('provider error')
    error.stack = 'at request (moz-extension://abcd-1234/scripts/inpage.js:1:2)'

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(false)
  })

  it('should still show app errors that merely mention MetaMask in prose', () => {
    const error = new TypeError('Cannot read properties of undefined (reading "metamask")')
    error.stack = 'at render (https://example.test/static/js/bundle.js:1:2)'

    expect(shouldShowDevOverlayRuntimeError(error)).toBe(true)
  })
})

function createFetchFailure(message: string, frames: string[]): TypeError {
  const error = new TypeError(message)
  error.stack = [`TypeError: ${message}`, ...frames.map((frame) => `    ${frame}`)].join('\n')
  return error
}

describe('configureInterfaceEntryPreamble', () => {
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
    delete window.__UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__
  })

  it('should install the dev overlay runtime error filter in development', () => {
    envRecord.NODE_ENV = 'development'
    stubLocation(
      { protocol: 'https:', hostname: 'syncnode.example.ts.net', port: '10000', href: 'https://syncnode.example.ts.net:10000/' },
      () => configureInterfaceEntryPreamble(),
    )
    const filter = window.__UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__
    expect(filter?.(new Error('Connection interrupted while trying to subscribe'))).toBe(false)
    expect(filter?.(new Error('real bug'))).toBe(true)
  })

  it('should not install the dev overlay runtime error filter outside development', () => {
    envRecord.NODE_ENV = 'production'
    configureInterfaceEntryPreamble()
    expect(window.__UNISWAP_DEV_OVERLAY_RUNTIME_ERROR_FILTER__).toBeUndefined()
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

  it('should redirect to http when isDevEnv, https, localhost:3000', () => {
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

  it('should redirect 127.0.0.1 to localhost on http in development for WebAuthn rpId', () => {
    envRecord.NODE_ENV = 'development'
    const calls = stubLocation(
      {
        protocol: 'http:',
        hostname: '127.0.0.1',
        port: '3000',
        href: 'http://127.0.0.1:3000/swap',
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

  it('should not redirect when port is not the default web dev server port', () => {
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

  it('should not redirect when not isDevEnv', () => {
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

  it('should suppress recoverable graphql ws close 3000 invalid audience via window error message', () => {
    const msg =
      'WebSocket connection closed abnormally with code: 3000 reason: invalid audience (some detail)'
    const event = new ErrorEvent('error', {
      message: msg,
      cancelable: true,
    })
    configureInterfaceEntryPreamble()
    window.dispatchEvent(event)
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
