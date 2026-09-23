import { providers as ethersProviders } from 'ethers/lib/ethers'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createEthersProvider } from 'uniswap/src/features/providers/createEthersProvider'

describe('createEthersProvider', () => {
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

  it('uses /api/rpc on web when backend proxy is enabled', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'

    const provider = createEthersProvider(UniverseChainId.Mainnet)

    expect(provider).toBeInstanceOf(ethersProviders.JsonRpcProvider)
    expect(provider?.connection?.url).toBe('/api/rpc?chainId=1')
  })

  it('uses direct rpc URLs when backend proxy is disabled', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'

    const provider = createEthersProvider(UniverseChainId.Mainnet)

    expect(provider).toBeInstanceOf(ethersProviders.JsonRpcProvider)
    expect(provider).toBeInstanceOf(ethersProviders.StaticJsonRpcProvider)
    expect(provider?.connection?.url).toMatch(/^https?:\/\//)
    expect(provider?.connection?.url.includes('/api/rpc')).toBe(false)
    // Fixed network at construction — no remote detectNetwork bootstrap sockets.
    expect(provider?.network?.chainId).toBe(UniverseChainId.Mainnet)
  })

  it('respects local anvil per-chain override in direct mode', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:9555'

    const provider = createEthersProvider(UniverseChainId.Mainnet)

    expect(provider).toBeInstanceOf(ethersProviders.JsonRpcProvider)
    expect(provider?.connection?.url).toBe('http://127.0.0.1:9555')
  })
})
