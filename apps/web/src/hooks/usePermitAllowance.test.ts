import type { JsonRpcSigner } from '@ethersproject/providers'
import { Token } from '@uniswap/sdk-core'
import { useEthersSigner } from 'hooks/useEthersSigner'
import { usePermitAllowance, useUpdatePermitAllowance } from 'hooks/usePermitAllowance'
import { mocked } from 'test-utils/mocked'
import { act, renderHook } from 'test-utils/render'
import {
  createJestConnectorForWagmiAccountMock,
  createMockUseReadContractSuccess,
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
import * as signing from 'utils/signing'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useAccount as useAccountWagmi, useChainId, useReadContract } from 'wagmi'

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useReadContract: jest.fn(),
    useAccount: jest.fn(),
    useChainId: jest.fn(),
  }
})

jest.mock('hooks/useTriggerOnTransactionType', () => ({
  useTriggerOnTransactionType: jest.fn(),
}))

jest.mock('hooks/useEthersSigner', () => ({
  useEthersSigner: jest.fn(),
}))

jest.mock('utils/signing', () => ({
  signTypedData: jest.fn(),
}))

const USDC = new Token(
  UniverseChainId.Mainnet,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  6,
  'USDC',
  'USD Coin',
)

describe('usePermitAllowance', () => {
  beforeEach(() => {
    mocked(useReadContract).mockReturnValue(
      createMockUseReadContractSuccess(undefined, jest.fn()),
    )
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountDisconnected() as ReturnType<typeof useAccountWagmi>,
    )
    mocked(useChainId).mockReturnValue(UniverseChainId.Mainnet)
  })

  it('should return undefined fields when query is disabled (missing owner)', () => {
    const { result } = renderHook(() =>
      usePermitAllowance(USDC, undefined, '0x0000000000000000000000000000000000000002'),
    )
    expect(result.current.permitAllowance).toBeUndefined()
    expect(result.current.expiration).toBeUndefined()
    expect(result.current.nonce).toBeUndefined()
  })

  it('should map readContract tuple to CurrencyAmount and nonce', () => {
    mocked(useReadContract).mockReturnValue(
      createMockUseReadContractSuccess([123456n, 999n, 7n], jest.fn()),
    )

    const { result } = renderHook(() =>
      usePermitAllowance(
        USDC,
        '0x0000000000000000000000000000000000000B0b',
        '0x0000000000000000000000000000000000000D01',
      ),
    )

    expect(result.current.nonce).toBe(7n)
    expect(result.current.expiration).toBe(999n)
    expect(result.current.permitAllowance?.quotient.toString()).toBe('123456')
    expect(result.current.permitAllowance?.currency.equals(USDC)).toBe(true)
  })
})

describe('useUpdatePermitAllowance', () => {
  const signTypedDataMock = mocked(signing.signTypedData)

  beforeEach(() => {
    signTypedDataMock.mockReset()
    signTypedDataMock.mockResolvedValue('0xsig' as `0x${string}`)
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountConnected({
        address: '0x0000000000000000000000000000000000000B0b',
        chainId: UniverseChainId.Mainnet,
        connector: createJestConnectorForWagmiAccountMock(),
      }) as ReturnType<typeof useAccountWagmi>,
    )
    mocked(useChainId).mockReturnValue(UniverseChainId.Mainnet)
    mocked(useEthersSigner).mockReturnValue({} as unknown as JsonRpcSigner)
  })

  it('should call onPermitSignature after signTypedData succeeds', async () => {
    const onPermitSignature = jest.fn()
    const { result } = renderHook(() =>
      useUpdatePermitAllowance(USDC, '0x0000000000000000000000000000000000000c0c', 0, onPermitSignature),
    )

    await act(async () => {
      await result.current()
    })

    expect(signTypedDataMock).toHaveBeenCalled()
    expect(onPermitSignature).toHaveBeenCalledWith(
      expect.objectContaining({
        signature: '0xsig',
        spender: '0x0000000000000000000000000000000000000c0c',
      }),
    )
  })

  it('should throw when wallet is not connected', async () => {
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountDisconnected() as ReturnType<typeof useAccountWagmi>,
    )
    const { result } = renderHook(() =>
      useUpdatePermitAllowance(USDC, '0x0000000000000000000000000000000000000c0c', 0, jest.fn()),
    )

    await act(async () => {
      await expect(result.current()).rejects.toThrow('wallet not connected')
    })
  })

  it('should throw when token is missing', async () => {
    const { result } = renderHook(() =>
      useUpdatePermitAllowance(undefined, '0x0000000000000000000000000000000000000c0c', 0, jest.fn()),
    )

    await act(async () => {
      await expect(result.current()).rejects.toThrow('missing token')
    })
  })
})
