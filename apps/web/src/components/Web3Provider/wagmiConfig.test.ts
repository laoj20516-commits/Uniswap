import { ThemeController } from '@reown/appkit-controllers'
import {
  applyWalletConnectModalThemeBootstrap,
  orderedTransportUrls,
} from 'components/Web3Provider/wagmiConfig'
import { getOrderedJsonRpcHttpUrls, getRpcProxyUrl } from 'constants/rpcProxy'

/** Node `ProcessEnv` typings are read-only; tests mutate the same object via a writable view. */
const env = process.env as Record<string, string | undefined>

function mockMatchMedia(matches: boolean): void {
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches,
    media: query,
    addListener: jest.fn(),
    removeListener: jest.fn(),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    dispatchEvent: jest.fn(),
  })) as unknown as typeof window.matchMedia
}

describe('orderedTransportUrls', () => {
  const prev = env.REACT_APP_RPC_USE_BACKEND_PROXY

  afterEach(() => {
    if (prev === undefined) {
      delete env.REACT_APP_RPC_USE_BACKEND_PROXY
    } else {
      env.REACT_APP_RPC_USE_BACKEND_PROXY = prev
    }
  })

  it('uses backend proxy when REACT_APP_RPC_USE_BACKEND_PROXY=true', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    const chain = { id: 1 }
    const result = orderedTransportUrls(chain as any)
    expect(result).toHaveLength(1)
    expect(result[0]).toBe(getRpcProxyUrl(1))
    expect(result[0]).toBe('/api/rpc?chainId=1')
  })

  it('uses backend proxy URL for arbitrary chain id when proxy flag is set', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    const chain = { id: 137 }
    const result = orderedTransportUrls(chain as any)
    expect(result).toEqual(['/api/rpc?chainId=137'])
  })

  it('defaults to direct RPC list (not /api/rpc) when proxy flag is unset', () => {
    delete env.REACT_APP_RPC_USE_BACKEND_PROXY
    const chain = { id: 1 }
    const result = orderedTransportUrls(chain as any)
    expect(result.length).toBeGreaterThan(0)
    expect(result[0]).toMatch(/^https?:\/\//)
    expect(result.some((u) => u.includes('/api/rpc'))).toBe(false)
    expect(getOrderedJsonRpcHttpUrls(1)).toEqual(result)
  })
})

describe('applyWalletConnectModalThemeBootstrap', () => {
  beforeEach(() => {
    jest.mocked(ThemeController.setThemeVariables).mockClear()
    jest.mocked(ThemeController.setThemeMode).mockClear()
  })

  it('calls ThemeController.setThemeVariables and setThemeMode with light when prefers-color-scheme is light', () => {
    mockMatchMedia(false)

    applyWalletConnectModalThemeBootstrap()

    expect(ThemeController.setThemeVariables).toHaveBeenCalledTimes(1)
    expect(ThemeController.setThemeVariables).toHaveBeenCalledWith(
      expect.objectContaining({
        '--w3m-accent': expect.any(String),
        '--w3m-z-index': expect.anything(),
      }),
    )
    expect(ThemeController.setThemeMode).toHaveBeenCalledWith('light')
  })

  it('calls ThemeController.setThemeMode with dark when prefers-color-scheme is dark', () => {
    mockMatchMedia(true)

    applyWalletConnectModalThemeBootstrap()

    expect(ThemeController.setThemeVariables).toHaveBeenCalledTimes(1)
    expect(ThemeController.setThemeMode).toHaveBeenCalledWith('dark')
  })
})
