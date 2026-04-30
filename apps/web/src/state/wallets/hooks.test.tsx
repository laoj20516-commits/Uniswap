import { useConnectedWallets } from 'state/wallets/hooks'
import { Wallet } from 'state/wallets/types'
import { act } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'

describe('useConnectedWallets', () => {
  it('should return the connected wallets', async () => {
    const { result } = await renderHookAndFlush(() => useConnectedWallets())
    expect(result.current[0]).toEqual([])
  })
  it('should add a wallet', async () => {
    const { result } = await renderHookAndFlush(() => useConnectedWallets())
    const wallet: Wallet = {
      walletName: 'Uniswap Extension',
      account: '0x123',
    }
    act(() => {
      result.current[1](wallet)
    })
    expect(result.current[0]).toEqual([wallet])
  })
})
