import { getPermit2Address } from 'constants/permit2'
import { PERMIT2_FLOW_PRECONDITION_MESSAGES } from 'utils/permit2FlowErrors'
import { usePermit2Sign } from 'hooks/usePermit2Sign'
import { mocked } from 'test-utils/mocked'
import { act, renderHook } from 'test-utils/render'
import {
  createJestConnectorForWagmiAccountMock,
  createMockUseWalletClientPending,
  createMockUseWalletClientSuccess,
  createMockViemPublicClientStub,
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
import type { Address } from 'viem'
import { useAccount, useChainId, usePublicClient, useWalletClient } from 'wagmi'

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useAccount: jest.fn(),
    useChainId: jest.fn(),
    useWalletClient: jest.fn(),
    usePublicClient: jest.fn(),
  }
})

const token = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' as Address
const spender = getPermit2Address(1)
const walletAddress = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8' as `0x${string}`

describe('usePermit2Sign', () => {
  const signTypedData = jest.fn()
  const readContract = jest.fn()

  beforeEach(() => {
    signTypedData.mockReset()
    signTypedData.mockImplementation(async () => '0x' + 'ab'.repeat(65) as `0x${string}`)
    readContract.mockReset()
    readContract.mockResolvedValue([0n, 0n, 3n])

    mocked(useAccount).mockReturnValue(
      createMockWagmiAccountConnected({
        address: walletAddress,
        chainId: 1,
        connector: createJestConnectorForWagmiAccountMock(),
      }) as ReturnType<typeof useAccount>,
    )
    mocked(useChainId).mockReturnValue(1)
    mocked(useWalletClient).mockReturnValue(createMockUseWalletClientSuccess({ signTypedData }))
    mocked(usePublicClient).mockReturnValue(createMockViemPublicClientStub({ readContract }))
  })

  it('should read nonce, build permit, and return signature', async () => {
    const { result } = renderHook(() => usePermit2Sign())

    await act(async () => {
      const out = await result.current.sign(token, spender, 100n)
      expect(out.signature).toMatch(/^0x[a-fA-F0-9]+$/)
      expect(out.nonce).toBe(3n)
    })

    expect(readContract).toHaveBeenCalled()
    expect(signTypedData).toHaveBeenCalledWith(
      expect.objectContaining({
        account: walletAddress,
        primaryType: 'PermitSingle',
      }),
    )
    expect(result.current.error).toBeNull()
  })

  it('should set error and rethrow when assertReady throws', async () => {
    mocked(useAccount).mockReturnValue(createMockWagmiAccountDisconnected() as ReturnType<typeof useAccount>)
    mocked(useWalletClient).mockReturnValue(createMockUseWalletClientPending())

    const { result } = renderHook(() => usePermit2Sign())

    await act(async () => {
      await expect(result.current.sign(token, spender, 1n)).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_CONNECTED,
      )
    })

    expect(result.current.error?.message).toBe(PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_NOT_CONNECTED)
  })

  it('should reject INVALID_AMOUNT for zero amount', async () => {
    const { result } = renderHook(() => usePermit2Sign())

    await act(async () => {
      await expect(result.current.sign(token, spender, 0n)).rejects.toThrow(
        PERMIT2_FLOW_PRECONDITION_MESSAGES.INVALID_AMOUNT,
      )
    })
  })
})
