import { getPermit2AllowanceSpenderAddress } from 'constants/permit2'
import type { SerializablePermitSingle } from 'types/permit2'
import { setPermit2Status } from 'hooks/permitFlowSingleton'
import { useCsrfToken } from 'hooks/useCsrfToken'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { useWagmiAccount, useWagmiChainId, useWagmiPublicClient } from 'hooks/wagmiHooks'
import { useWalletFlow } from 'hooks/useWalletFlow'
import { mocked } from 'test-utils/mocked'
import { act } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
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
import { getCsrfToken } from 'utils/csrf'
import { getAddress, type Hash } from 'viem'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiAccount: jest.fn(),
  useWagmiChainId: jest.fn(),
  useWagmiPublicClient: jest.fn(),
}))

jest.mock('hooks/useCsrfToken', () => ({
  useCsrfToken: jest.fn(),
}))
jest.mock('hooks/usePermit2Sign', () => ({
  usePermit2Sign: jest.fn(),
}))
jest.mock('utils/permit2Api', () => ({
  checkPermitStatusAPI: jest.fn(),
}))
jest.mock('utils/permit2Service', () => ({
  submitPermit2: jest.fn(),
}))
jest.mock('utils/csrf', () => ({
  getCsrfToken: jest.fn(),
}))
jest.mock('hooks/permitFlowSingleton', () => ({
  setPermit2Status: jest.fn(),
}))

const tokenAddress = getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
const walletAddress = getAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')
const testSignature = ('0x' + 'dd'.repeat(65)) as Hash

const testSerializedPermit: SerializablePermitSingle = {
  details: {
    token: tokenAddress,
    amount: '115792089237316195423570985008687907853269984665640564039457584007913129639935',
    expiration: '9999999999',
    nonce: '9',
  },
  spender: getPermit2AllowanceSpenderAddress(1),
  sigDeadline: '9999999999',
  chainId: 1,
}

function setupConnectedWallet(readContract: jest.Mock) {
  mocked(useWagmiAccount).mockReturnValue(
    createMockWagmiAccountConnected({
      address: walletAddress,
      chainId: 1,
      connector: createJestConnectorForWagmiAccountMock(),
    }) as ReturnType<typeof useWagmiAccount>,
  )
  mocked(useWagmiChainId).mockReturnValue(1)
  mocked(useWagmiPublicClient).mockReturnValue(createMockViemPublicClientStub({ readContract }))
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
    sign.mockResolvedValue({ signature: testSignature, nonce: 9n, serializedPermit: testSerializedPermit })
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

    mocked(checkPermitStatusAPI).mockResolvedValue({ hasStoredPermitSig: false, nonce: '0' })
    mocked(submitPermit2).mockResolvedValue(undefined)
    mocked(getCsrfToken).mockResolvedValue(null)
  })

  it('should set error and reject when wallet is not connected', async () => {
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountDisconnected() as ReturnType<typeof useWagmiAccount>,
    )

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    // `start()` 失败路径必须以 rejected Promise 结束，契约：consumer `.then/.catch` 依赖
    // reject 走错误分支；若吞掉异常，`usePermitAfterConnect` 会把失败误判为 'done'。
    await act(async () => {
      await expect(result.current.start()).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN,
      )
    })

    expect(result.current.error).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.CONNECT_WALLET_CN)
    expect(result.current.success).toBe(false)
    expect(sign).not.toHaveBeenCalled()
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('error', undefined, 1)
  })

  it('should set error and reject when CSRF token is missing after refresh', async () => {
    mocked(useCsrfToken).mockReturnValue({
      token: null,
      isLoading: false,
      error: null,
      refreshToken,
    })
    refreshToken.mockResolvedValue(null)

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await expect(result.current.start()).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.CSRF_TOKEN_FAILED,
      )
    })

    expect(refreshToken).toHaveBeenCalled()
    expect(getCsrfToken).toHaveBeenCalled()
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

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(refreshToken).toHaveBeenCalled()
    expect(getCsrfToken).toHaveBeenCalled()
    expect(sign).toHaveBeenCalled()
    expect(submitPermit2).toHaveBeenCalledWith(
      expect.objectContaining({
        csrfToken: refreshed,
      }),
    )
    expect(result.current.success).toBe(true)
  })

  it('should return early when backend reports existing stored Layer B signature', async () => {
    mocked(checkPermitStatusAPI).mockResolvedValue({
      hasStoredPermitSig: true,
      nonce: '1',
    })

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    let startResult: Awaited<ReturnType<typeof result.current.start>> | undefined
    await act(async () => {
      startResult = await result.current.start()
    })

    expect(checkPermitStatusAPI).toHaveBeenCalledWith(walletAddress, 1, tokenAddress)
    expect(sign).not.toHaveBeenCalled()
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(startResult).toEqual({ outcome: 'skipped', reason: 'stored_permit_sig' })
  })

  it('should return early when on-chain Layer B allowance is already positive', async () => {
    readContract.mockResolvedValue({ amount: 1n })

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    let startResult: Awaited<ReturnType<typeof result.current.start>> | undefined
    await act(async () => {
      startResult = await result.current.start()
    })

    expect(readContract).toHaveBeenCalled()
    expect(sign).not.toHaveBeenCalled()
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(false)
    expect(startResult).toEqual({ outcome: 'skipped', reason: 'onchain_b_allowance' })
  })

  it('should sign, submit to backend, set success and permit status when flow completes', async () => {
    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
        amount: 50n,
      }),
    )

    let startResult: Awaited<ReturnType<typeof result.current.start>> | undefined
    await act(async () => {
      startResult = await result.current.start()
    })

    expect(sign).toHaveBeenCalledWith(tokenAddress, getPermit2AllowanceSpenderAddress(1), 50n, {
      expiration: expect.any(BigInt),
      sigDeadline: expect.any(BigInt),
    })
    expect(submitPermit2).toHaveBeenCalledWith(
      expect.objectContaining({
        signature: testSignature,
        nonce: 9n,
        token: tokenAddress,
        chainId: 1,
        from: walletAddress,
        csrfToken: 'test-csrf-token',
        serializedPermit: testSerializedPermit,
      }),
    )
    expect(result.current.success).toBe(true)
    expect(result.current.data).toEqual({ signature: testSignature, nonce: 9n })
    expect(result.current.error).toBeNull()
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('done', walletAddress, 1)
    expect(startResult).toEqual({ outcome: 'signed' })
  })

  it('should call onSuccess instead of submitPermit2 when onSuccess is provided', async () => {
    const onSuccess = jest.fn().mockResolvedValue(undefined)

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
        onSuccess,
      }),
    )

    await act(async () => {
      await result.current.start()
    })

    expect(onSuccess).toHaveBeenCalledWith(testSignature, 9n, testSerializedPermit)
    expect(submitPermit2).not.toHaveBeenCalled()
    expect(result.current.success).toBe(true)
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('done', walletAddress, 1)
  })

  it('should set error, reject, and set permit status when sign rejects (user cancels signature)', async () => {
    sign.mockRejectedValueOnce(new Error('USER_REJECTED'))

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    // 用户拒签（code 4100 / "USER_REJECTED"）必须让 `start()` reject：
    // 上游 `usePermitAfterConnect` 只有在 `.catch` 分支才会
    //   - `writeStatus('error')`（不会再被 `.then` 的 'done' 反向覆盖）
    //   - 弹 Permit2Error popup 提示用户
    //   - 不设 `hasRunRef.current = true`，保留重试机会
    await act(async () => {
      await expect(result.current.start()).rejects.toThrow('USER_REJECTED')
    })

    expect(result.current.error).toBe(PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE)
    expect(result.current.success).toBe(false)
    expect(mocked(setPermit2Status)).toHaveBeenCalledWith('error', walletAddress, 1)
    // 防回归：失败路径绝不能再走到 'done'，否则会被
    // `usePermitAfterConnect` 的 .then 分支反向覆盖回成功态并永久锁 `hasRunRef`。
    expect(mocked(setPermit2Status)).not.toHaveBeenCalledWith('done', walletAddress, 1)
  })

  it('should treat missing publicClient as zero allowance and continue to sign', async () => {
    mocked(useWagmiPublicClient).mockReturnValue(undefined)

    const { result } = await renderHookAndFlush(() =>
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

  it('should expose combined loading when sign hook is loading', async () => {
    mocked(usePermit2Sign).mockReturnValue({
      sign,
      isLoading: true,
      error: null,
    })

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    expect(result.current.loading).toBe(true)
  })

  it('should expose sign error message when no local error is set', async () => {
    mocked(usePermit2Sign).mockReturnValue({
      sign,
      isLoading: false,
      error: { name: 'x', message: 'sign-hook-error' } as Error,
    })

    const { result } = await renderHookAndFlush(() =>
      useWalletFlow({
        tokenAddress,
      }),
    )

    expect(result.current.error).toBe('sign-hook-error')
  })
})
