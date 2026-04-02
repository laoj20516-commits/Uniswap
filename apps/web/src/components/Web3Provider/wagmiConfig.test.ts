import { getOrderedJsonRpcHttpUrls, getRpcProxyUrl } from 'constants/rpcProxy'
import { orderedTransportUrls } from 'components/Web3Provider/wagmiConfig'

/** Node `ProcessEnv` typings are read-only; tests mutate the same object via a writable view. */
const env = process.env as Record<string, string | undefined>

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
