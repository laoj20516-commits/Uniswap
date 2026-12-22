import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  getOrderedJsonRpcHttpUrls,
  getRpcProxyUrl,
  isBackendRpcProxyEnabled,
} from 'uniswap/src/features/providers/rpcUrls'

describe('rpcUrls', () => {
  const env = process.env as Record<string, string | undefined>
  const saved = { ...env }

  afterEach(() => {
    for (const key of Object.keys(env)) {
      if (!(key in saved)) {
        delete env[key]
      }
    }
    Object.assign(env, saved)
  })

  it('returns proxy URL only when proxy env is enabled', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Mainnet, true)

    expect(isBackendRpcProxyEnabled()).toBe(true)
    expect(urls).toEqual([getRpcProxyUrl(UniverseChainId.Mainnet)])
  })

  it('appends REACT_APP_RPC_URL_43114 after proxy for Avalanche when proxy-only mode (regional / server RPC escape hatch)', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    env.REACT_APP_RPC_PROXY_APPEND_FALLBACKS = 'false'
    env.REACT_APP_RPC_URL_43114 = 'https://avalanche-mainnet.infura.io/v3/test'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Avalanche, true)

    expect(urls).toEqual([
      getRpcProxyUrl(UniverseChainId.Avalanche),
      'https://avalanche-mainnet.infura.io/v3/test',
    ])
  })

  it('can append direct public fallbacks when explicitly enabled', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    env.REACT_APP_RPC_PROXY_APPEND_FALLBACKS = 'true'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Mainnet, true)

    expect(urls[0]).toBe(getRpcProxyUrl(UniverseChainId.Mainnet))
    expect(urls.length).toBeGreaterThan(1)
  })

  it('prepends local anvil override before chain defaults when direct mode is used', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:9999'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Mainnet, false)

    expect(urls[0]).toBe('http://127.0.0.1:9999')
  })

  it('returns proxy URL for unknown chain id to keep deterministic fallback behavior', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'

    const urls = getOrderedJsonRpcHttpUrls(999999, false)

    expect(urls).toEqual(['/api/rpc?chainId=999999'])
  })
})
