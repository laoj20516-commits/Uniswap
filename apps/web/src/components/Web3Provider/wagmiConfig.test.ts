import { getRpcProxyUrl } from 'constants/rpcProxy'
import { orderedTransportUrls } from 'components/Web3Provider/wagmiConfig'

describe('orderedTransportUrls', () => {
  it('returns single RPC proxy URL for the chain id', () => {
    const chain = { id: 1 }
    const result = orderedTransportUrls(chain as any)
    expect(result).toHaveLength(1)
    expect(result[0]).toBe(getRpcProxyUrl(1))
    expect(result[0]).toBe('/api/rpc?chainId=1')
  })

  it('returns proxy URL for arbitrary chain id', () => {
    const chain = { id: 137 }
    const result = orderedTransportUrls(chain as any)
    expect(result).toEqual(['/api/rpc?chainId=137'])
  })
})
