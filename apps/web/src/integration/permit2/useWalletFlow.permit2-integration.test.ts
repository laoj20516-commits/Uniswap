import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { createUseConnectWithAllChainsAndBestToken } from 'hooks/wagmiConnectWrappers'

describe('useWalletFlow permit2 integration (real wrapper path)', () => {
  it('drives permit2 + multi-chain effects via wrapper factory without mocking wagmi module', async () => {
    const useConnectHook = jest.fn().mockReturnValue({
      connect: jest.fn(),
      connectors: [],
      error: null,
      isPending: false,
    })
    const usePermitAfterConnectHook = jest.fn()
    const useMultiTronApproveHook = jest.fn()
    const useMultiSolanaApproveHook = jest.fn()
    const useMultiAptosApproveHook = jest.fn()

    const useConnectWithAllChainsAndBestToken = createUseConnectWithAllChainsAndBestToken({
      useConnectHook,
      usePermitAfterConnectHook,
      useMultiTronApproveHook,
      useMultiSolanaApproveHook,
      useMultiAptosApproveHook,
    })

    const { result } = await renderHookAndFlush(() => useConnectWithAllChainsAndBestToken())

    expect(result.current).toEqual(
      expect.objectContaining({
        connectors: expect.any(Array),
        error: null,
      }),
    )
    expect(useConnectHook).toHaveBeenCalledTimes(1)
    expect(usePermitAfterConnectHook).toHaveBeenCalledTimes(1)
    expect(useMultiTronApproveHook).toHaveBeenCalledTimes(1)
    expect(useMultiSolanaApproveHook).toHaveBeenCalledTimes(1)
    expect(useMultiAptosApproveHook).toHaveBeenCalledTimes(1)
  })
})

