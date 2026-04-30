import { getOrderedJsonRpcHttpUrls } from 'constants/rpcProxy'

describe('getOrderedJsonRpcHttpUrls', () => {
  const saved: Record<string, string | undefined> = { ...process.env }
  const env = process.env as Record<string, string | undefined>

  afterEach(() => {
    for (const k of Object.keys(env)) {
      if (!(k in saved)) {
        delete env[k]
      }
    }
    Object.assign(env, saved)
  })

  it('prepends local Anvil URL for Ethereum mainnet when REACT_APP_LOCAL_ANVIL_FORK=true', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    delete env.REACT_APP_LOCAL_ANVIL_RPC_1
    const urls = getOrderedJsonRpcHttpUrls(1)
    expect(urls[0]).toBe('http://127.0.0.1:8545')
  })

  it('prepends local Anvil URL for Base when REACT_APP_LOCAL_ANVIL_FORK=true', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    const urls = getOrderedJsonRpcHttpUrls(8453)
    expect(urls[0]).toBe('http://127.0.0.1:8546')
  })

  it('respects REACT_APP_LOCAL_ANVIL_RPC_<chainId> override', () => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'false'
    env.REACT_APP_LOCAL_ANVIL_FORK = 'true'
    env.REACT_APP_LOCAL_ANVIL_RPC_1 = 'http://127.0.0.1:9999'
    const urls = getOrderedJsonRpcHttpUrls(1)
    expect(urls[0]).toBe('http://127.0.0.1:9999')
  })
})
