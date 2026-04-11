import { getPermit2Address } from 'constants/permit2'
import { setPermit2Status } from 'hooks/permitFlowSingleton'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { useWalletFlow } from 'hooks/useWalletFlow'
import { mocked } from 'test-utils/mocked'
import { act, renderHook } from 'test-utils/render'
import {
  createJestConnectorForWagmiAccountMock,
  createMockViemPublicClientStub,
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
import { checkPermitStatusAPI } from 'utils/permit2Api'
import {
  PERMIT2_FLOW_PRECONDITION_MESSAGES,
  PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE,
} from 'utils/permit2FlowErrors'
import { submitPermit2 } from 'utils/permit2Service'
import type { Address, Hash } from 'viem'
import { useAccount, useChainId, usePublicClient } from 'wagmi'

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useAccount: jest.fn(),
    useChainId: jest.fn(),
    usePublicClient: jest.fn(),
  }
})

jest.mock('hooks/useCsrfToken')
jest.mock('hooks/usePermit2Sign')
jest.mock('utils/permit2Api')
jest.mock('utils/permit2Service')
jest.mock('hooks/permitFlowSingleton', () => ({
  setPermit2Status: jest.fn(),
}))

const tokenAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address
const walletAddress = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as Address
const testSignature = ('0x' + 'dd'.repeat(65)) as Hash

function setupConnectedWallet(readContract: jest.Mock) {
  mocked(useAccount).mockReturnValue(
    createMockWagmiAccountConnected({
      address: walletAddress,
      chainId: 1,
      connector: createJestConnectorForWagmiAccountMock(),
    }) as ReturnType<typeof useAccount>,
  )
  mocked(useChainId).mockReturnValue(1)
  mocked(usePublicClient).mockReturnValue(createMockViemPublicClientStub({ readContract }))
}

describe('useWalletFlow', () => {
  const readContract = jest.fn()
  const sign = jest.fn()
  const refreshToken = jest.fn()

  beforeEach(() => {
    jest.clearAllMocks()
    readContract.mockReset()
    readContract.mockResolvedValue({ amount: 0n })
    sign.mockReset()
    sign.mockResolvedValue({ signature: testSignature, nonce: 9n })
    refreshToken.mockReset()
    refreshToken.mockResolvedValue(null)

    setupConnectedWallet(readContract)

    mocked(useCsrfToken).mockReturnValue({
      token: 'test-csrf-token',
      isLoading: false,
      error: null,
      refreshToken,
    })

    mocked(usePermit2Sign).mockReturnValue({
      sign,
      isLoading: false,
      error: null,
    })

    mocked(checkPermitStatusAPI).mockResolvedValue({ hasPermit: false, nonce: '0' })
    mocked(submitPermit2).mockResolvedValue(undefined)
  })

  it('should set error when wallet is not connected', async () => {
    mocked(useAccount).mockReturnValue(createMockWagmiAccountDisconnected() as ReturnType<typeof useAccount>)

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(result.current.error).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN)
    expect(result.current.success).toBe(false)
    expect(sign).not.toHaveBeenCalled()
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('error', undefined, 1)
  })

  it('should set error when CSRF token is missing after refresh', async () => {
    mocked(useCsrfToken).mockReturnValue({
      token: null,
      isLoading: false,
      error: null,
      refreshToken,
    })
    refreshToken.mockResolvedValue(null)

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(refreshToken).toHaveBeenCalled()
    expect(result.current.error).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.CSRF_TOKEN_FAILED)
    expect(sign).not.toHaveBeenCalled()
  })

  it('should use CSRF token returned by refresh in the same tick when hook token is null', async () => {
    const refreshed = 'refreshed-csrf-token'
    mocked(useCsrfToken).mockReturnValue({
      token: null,
      isLoading: false,
      error: null,
      refreshToken,
    })
    refreshToken.mockResolvedValue(refreshed)

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(refreshToken).toHaveBeenCalled()
    expect(sign).toHaveBeenCalled()
    expect(submitPermit2).toHaveBeenCalledWith(
      expect.objectContaining({
        csrfToken: refreshed,
      }),
    )
    expect(result.current.success).toBe(true)
  })

  it('should return early when backend reports existing permit', async () => {
    mocked(checkPermitStatusAPI).mockResolvedValue({ hasPermit: true, nonce: '1' })

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(checkPermitStatusAPI).toHaveBeenCalledWith(walletAddress, 1, tokenAddress)
    expect(sign).not.toHaveBeenCalled()
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(false)
  })

  it('should return early when on-chain allowance is already positive', async () => {
    readContract.mockResolvedValue({ amount: 1n })

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(readContract).toHaveBeenCalled()
    expect(sign).not.toHaveBeenCalled()
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(false)
  })

  it('should sign, submit to backend, set success and permit status when flow completes', async () => {
    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
        amount: 50n,
        deadlineSeconds: 3600,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(sign).toHaveBeenCalledWith(
      tokenAddress,
      getPermit2Address(1),
      50n,
      expect.any(BigInt),
    )
    expect(submitPermit2).toHaveBeenCalledWith(
      expect.objectContaining({
        signature: testSignature,
        nonce: 9n,
        token: tokenAddress,
        chainId: 1,
        from: walletAddress,
        csrfToken: 'test-csrf-token',
      }),
    )
    expect(result.current.success).toBe(true)
    expect(result.current.data).toEqual({ signature: testSignature, nonce: 9n })
    expect(result.current.error).toBeNull()
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('done', walletAddress, 1)
  })

  it('should call onSuccess instead of submitPermit2 when onSuccess is provided', async () => {
    const onSuccess = jest.fn().mockResolvedValue(undefined)

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
        onSuccess,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(onSuccess).toHaveBeenCalledWith(testSignature, 9n)
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(true)
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('done', walletAddress, 1)
  })

  it('should set error and permit status when sign rejects', async () => {
    sign.mockRejectedValueOnce(new Error('USER_REJECTED'))

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(result.current.error).toBe(PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE)
    expect(result.current.success).toBe(false)
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('error', walletAddress, 1)
  })

  it('should treat missing publicClient as zero allowance and continue to sign', async () => {
    mocked(usePublicClient).mockReturnValue(undefined as unknown as ReturnType<typeof usePublicClient>)

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(readContract).not.toHaveBeenCalled()
    expect(sign).toHaveBeenCalled()
    expect(result.current.success).toBe(true)
  })

  it('should expose combined loading when sign hook is loading', () => {
    mocked(usePermit2Sign).mockReturnValue({
      sign,
      isLoading: true,
      error: null,
    })

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    expect(result.current.loading).toBe(true)
  })

  it('should expose sign error message when no local error is set', () => {
    mocked(usePermit2Sign).mockReturnValue({
      sign,
      isLoading: false,
      error: { name: 'x', message: 'sign-hook-error' } as Error,
    })

    const { result } = renderHook(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    expect(result.current.error).toBe('sign-hook-error')
  })
})
