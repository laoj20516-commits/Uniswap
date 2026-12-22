import { getPermit2Address } from 'constants/permit2'
import {
  useWagmiAccount,
  useWagmiChainId,
  useWagmiPublicClient,
  useWagmiWalletClient,
} from 'hooks/wagmiHooks'
import { PERMIT2_FLOW_PRECONDITION_MESSAGES } from 'utils/permit2FlowErrors'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { mocked } from 'test-utils/mocked'
import { act } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createJestConnectorForWagmiAccountMock,
  createMockUseWalletClientPending,
  createMockUseWalletClientSuccess,
  createMockViemPublicClientStub,
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
import { getAddress } from 'viem'
jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiAccount: jest.fn(),
  useWagmiChainId: jest.fn(),
  useWagmiWalletClient: jest.fn(),
  useWagmiPublicClient: jest.fn(),
}))

const token = getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
const spender = getPermit2Address(1)
const walletAddress = getAddress('0x70997970C51812dc3A010C7d01b50e0d17dc79C8')

describe('usePermit2Sign', () => {
  const signTypedData = jest.fn()
  const readContract = jest.fn()

  beforeEach(() => {
    signTypedData.mockReset()
    signTypedData.mockImplementation(async () => '0x' + 'ab'.repeat(65) as `0x${string}`)
    readContract.mockReset()
    readContract.mockResolvedValue([0n, 0n, 3n])

    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountConnected({
        address: walletAddress,
        chainId: 1,
        connector: createJestConnectorForWagmiAccountMock(),
      }) as ReturnType<typeof useWagmiAccount>,
    )
    mocked(useWagmiChainId).mockReturnValue(1)
    mocked(useWagmiWalletClient).mockReturnValue(
      createMockUseWalletClientSuccess({
        signTypedData,
        getChainId: jest.fn().mockResolvedValue(1),
      }),
    )
    mocked(useWagmiPublicClient).mockReturnValue(createMockViemPublicClientStub({ readContract }))
  })

  it('should read nonce, build permit, and return signature', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      const out = await result.current.sign(token, spender, 100n)
      expect(out.signature).toMatch(/^0x[a-fA-F0-9]+$/)
      expect(out.nonce).toBe(3n)
      expect(out.serializedPermit).toBeDefined()
      expect(out.serializedPermit.details.token).toBe(token)
      expect(out.serializedPermit.chainId).toBe(1)
    })

    expect(readContract).toHaveBeenCalledWith(
      expect.objectContaining({
        address: getPermit2Address(1),
        functionName: 'allowance',
      }),
    )
    expect(signTypedData).toHaveBeenCalledWith(
      expect.objectContaining({
        account: walletAddress,
        primaryType: 'PermitSingle',
        domain: expect.objectContaining({
          verifyingContract: getPermit2Address(1),
          chainId: 1,
        }),
        message: expect.objectContaining({
          spender: expect.stringMatching(/^0x[a-fA-F0-9]{40}$/),
          details: expect.objectContaining({
            token: expect.stringMatching(/^0x[a-fA-F0-9]{40}$/),
          }),
        }),
      }),
    )
    const signedMessage = signTypedData.mock.calls[0][0].message as Record<string, unknown>
    expect(signedMessage).not.toHaveProperty('chainId')
    expect(result.current.error).toBeNull()
  })

  it('should accept object allowance shape with nonce=0', async () => {
    readContract.mockResolvedValueOnce({ nonce: 0 })
    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      const out = await result.current.sign(token, spender, 100n)
      expect(out.nonce).toBe(0n)
      expect(out.signature).toMatch(/^0x[a-fA-F0-9]+$/)
    })
  })

  it('should accept tuple allowance with uint48 nonce as number (viem)', async () => {
    readContract.mockReset()
    readContract.mockResolvedValue([0n, 0, 0])
    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      const out = await result.current.sign(token, spender, 100n)
      expect(out.nonce).toBe(0n)
    })
  })

  it('should set error and rethrow when assertReady throws', async () => {
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountDisconnected() as ReturnType<typeof useWagmiAccount>,
    )
    mocked(useWagmiWalletClient).mockReturnValue(createMockUseWalletClientPending())

    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      await expect(result.current.sign(token, spender, 1n)).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_CONNECTED,
      )
    })

    expect(result.current.error?.message).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_CONNECTED)
  })

  it('should reject INVALID_AMOUNT for zero amount', async () => {
    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      await expect(result.current.sign(token, spender, 0n)).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_AMOUNT,
      )
    })
  })

  it('should reject when wallet active chainId does not match permit domain chainId', async () => {
    mocked(useWagmiChainId).mockReturnValue(43114)
    mocked(useWagmiWalletClient).mockReturnValue(
      createMockUseWalletClientSuccess({
        signTypedData,
        getChainId: jest.fn().mockResolvedValue(1),
      }),
    )

    const { result } = await renderHookAndFlush(() => usePermit2Sign())

    await act(async () => {
      await expect(result.current.sign(token, spender, 1n)).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.CHAIN_ID_MISMATCH,
      )
    })

    expect(signTypedData).not.toHaveBeenCalled()
  })
})
