/**
 * 覆盖 `sideEffects.walletConnectPulseRewrite`（勿在 Jest 中 import `sideEffects.ts` 入口）。
 * 使用真实 `readReactAppEnvVar` / `window`；不使用 `jest.mock(...)` 伪造模块。
 * fetch / XHR 仅在用例内用闭包替换并在 `afterEach` 恢复。
 */
import { installWalletConnectPulseRequestRewrite } from 'sideEffects.walletConnectPulseRewrite'

const envRecord = process.env as Record<string, string | undefined>

describe('installWalletConnectPulseRequestRewrite', () => {
  let savedFetch: typeof window.fetch
  let savedXhrOpen: typeof XMLHttpRequest.prototype.open
  let savedPulseDisabled: string | undefined

  beforeEach(() => {
    savedFetch = window.fetch.bind(window)
    savedXhrOpen = XMLHttpRequest.prototype.open
    savedPulseDisabled = envRecord.REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED
  })

  afterEach(() => {
    window.fetch = savedFetch
    XMLHttpRequest.prototype.open = savedXhrOpen
    if (savedPulseDisabled === undefined) {
      delete envRecord.REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED
    } else {
      envRecord.REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED = savedPulseDisabled
    }
  })

  it('should rewrite pulse string URL to local proxy before calling the prior fetch implementation', async () => {
    const received: string[] = []
    window.fetch = (input: RequestInfo | URL, _init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }

    installWalletConnectPulseRequestRewrite()

    await window.fetch('https://pulse.walletconnect.org/v1/batch')

    expect(received).toEqual(['/api/walletconnect-pulse/v1/batch'])
  })

  it('should rewrite pulse URL when passing a URL object', async () => {
    const received: string[] = []
    window.fetch = (input: RequestInfo | URL, _init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }

    installWalletConnectPulseRequestRewrite()

    await window.fetch(new URL('https://pulse.walletconnect.org/foo/bar'))

    expect(received).toEqual(['/api/walletconnect-pulse/foo/bar'])
  })

  it('should rewrite pulse URL when passing a Request whose url targets pulse', async () => {
    const received: string[] = []
    window.fetch = (input: RequestInfo | URL, _init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }

    installWalletConnectPulseRequestRewrite()

    await window.fetch(new Request('https://pulse.walletconnect.org/telemetry'))

    expect(received).toEqual(['/api/walletconnect-pulse/telemetry'])
  })

  it('should pass non-pulse URLs through unchanged', async () => {
    const received: string[] = []
    window.fetch = (input: RequestInfo | URL, _init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }

    installWalletConnectPulseRequestRewrite()

    await window.fetch('https://example.com/unchanged')

    expect(received).toEqual(['https://example.com/unchanged'])
  })

  it('should not rewrite pulse URLs when REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED is 1', async () => {
    envRecord.REACT_APP_WALLETCONNECT_PULSE_PROXY_DISABLED = '1'

    const received: string[] = []
    window.fetch = (input: RequestInfo | URL, _init?: RequestInit) => {
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url
      received.push(url)
      return Promise.resolve(new Response('ok', { status: 200, statusText: 'OK' }))
    }

    installWalletConnectPulseRequestRewrite()

    await window.fetch('https://pulse.walletconnect.org/x')

    expect(received).toEqual(['https://pulse.walletconnect.org/x'])
  })

  it('should rewrite XMLHttpRequest.open URL for pulse origin', () => {
    const opens: Array<{ method: string; url: string }> = []
    XMLHttpRequest.prototype.open = function (
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null,
    ): void {
      const urlStr = typeof url === 'string' ? url : url.href
      opens.push({ method, url: urlStr })
      return savedXhrOpen.call(this, method, urlStr, async ?? true, username ?? null, password ?? null)
    }

    installWalletConnectPulseRequestRewrite()

    const xhr = new XMLHttpRequest()
    xhr.open('GET', 'https://pulse.walletconnect.org/submit')

    expect(opens).toEqual([{ method: 'GET', url: '/api/walletconnect-pulse/submit' }])
  })
})
