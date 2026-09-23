import { SUPPORTED_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  getOrderedJsonRpcHttpUrls,
  getReactAppRpcUrlOverride,
  getRpcProxyUrl,
  getSupportedEvmChainIdsForReactAppRpcUrl,
  isBackendRpcProxyEnabled,
  listSupportedChainIdsMissingReactAppRpcUrlMapping,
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

  it('appends REACT_APP_RPC_URL_10 after proxy for Optimism when proxy-only mode', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    env.REACT_APP_RPC_PROXY_APPEND_FALLBACKS = 'false'
    env.REACT_APP_RPC_URL_10 = 'https://mainnet.optimism.io'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Optimism, true)

    expect(urls).toEqual([getRpcProxyUrl(UniverseChainId.Optimism), 'https://mainnet.optimism.io'])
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

  it('prepends REACT_APP_RPC_URL_137 before chainInfo when direct mode is used', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'false'
    env.REACT_APP_RPC_URL_137 = 'https://polygon-override.example/rpc'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Polygon, false)

    expect(urls[0]).toBe('https://polygon-override.example/rpc')
  })

  it('prepends REACT_APP_RPC_URL_8453 before chainInfo when direct mode is used', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'false'
    env.REACT_APP_RPC_URL_8453 = 'https://base-override.example/rpc'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Base, false)

    expect(urls[0]).toBe('https://base-override.example/rpc')
  })

  it('falls back to REACT_APP_RPC_URL for Mainnet when REACT_APP_RPC_URL_1 is unset', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'false'
    delete env.REACT_APP_RPC_URL_1
    env.REACT_APP_RPC_URL = 'https://mainnet-generic.example/rpc'

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Mainnet, false)

    expect(urls[0]).toBe('https://mainnet-generic.example/rpc')
  })

  it('maps REACT_APP_RPC_URL_* for every SUPPORTED_CHAIN_IDS EVM chain (RPC_PROVIDERS parity)', () => {
    expect(listSupportedChainIdsMissingReactAppRpcUrlMapping()).toEqual([])
    expect(getSupportedEvmChainIdsForReactAppRpcUrl().length).toBe(
      SUPPORTED_CHAIN_IDS.filter((id) => id !== UniverseChainId.Solana).length,
    )
  })

  it('does not apply REACT_APP_RPC_URL_* for Sepolia (not in RPC_PROVIDERS main set)', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_RPC_URL_11155111 = 'https://sepolia-should-not-override.example/rpc'

    expect(getReactAppRpcUrlOverride(UniverseChainId.Sepolia)).toBeNull()
  })

  it('prefers REACT_APP_SOLANA_RPC_URL for Solana (aligned with svm/info/solana.ts)', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
    env.REACT_APP_SOLANA_RPC_URL = 'https://solana-override.example/rpc'

    expect(getReactAppRpcUrlOverride(UniverseChainId.Solana)).toBe('https://solana-override.example/rpc')

    const urls = getOrderedJsonRpcHttpUrls(UniverseChainId.Solana, true)
    expect(urls[0]).toBe('https://solana-override.example/rpc')
    expect(urls.some((u) => u.startsWith('/api/rpc'))).toBe(false)
  })

  it('returns proxy URL for unknown chain id to keep deterministic fallback behavior', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'

    const urls = getOrderedJsonRpcHttpUrls(999999, false)

    expect(urls).toEqual(['/api/rpc?chainId=999999'])
  })
})
