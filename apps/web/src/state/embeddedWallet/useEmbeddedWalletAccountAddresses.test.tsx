import { act, renderHook } from 'test-utils/renderHookUnit'
import { useEmbeddedWalletAccountAddresses, useEmbeddedWalletState } from 'state/embeddedWallet/store'

const addr1 = '0x0000000000000000000000000000000000000001'
const addr2 = '0x0000000000000000000000000000000000000002'

describe('useEmbeddedWalletAccountAddresses', () => {
  it('should return primary then linked and stay populated when isConnected is false', () => {
    const { result: addresses } = renderHook(() => useEmbeddedWalletAccountAddresses())
    const { result: state } = renderHook(() => useEmbeddedWalletState())

    try {
      expect(addresses.current).toEqual([])

      act(() => {
        state.current.setWalletAddress(addr1)
        state.current.setIsConnected(false)
        state.current.addLinkedWalletAddress(addr2)
      })

      expect(addresses.current).toEqual([addr1, addr2])
    } finally {
      act(() => {
        state.current.setWalletAddress(null)
        state.current.setIsConnected(false)
      })
    }
  })
})
