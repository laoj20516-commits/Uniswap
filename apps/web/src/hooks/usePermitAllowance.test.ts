import type { JsonRpcSigner } from '@ethersproject/providers'
import { Token } from '@uniswap/sdk-core'
import { useEthersSigner } from 'hooks/useEthersSigner'
import { usePermitAllowance, useUpdatePermitAllowance } from 'hooks/usePermitAllowance'
import { useWagmiChainId, useWagmiReadContract } from 'hooks/wagmiHooks'
import { mocked } from 'test-utils/mocked'
import { act } from 'test-utils/render'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createJestConnectorForWagmiAccountMock,
  createMockUseReadContractSuccess,
  createMockWagmiAccountConnected,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
import * as signing from 'utils/signing'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useAccount as useAccountWagmi } from 'hooks/useAccount'

const env = process.env as Record<string, string | undefined>
const savedRpcProxyFlag = env.REACT_APP_RPC_USE_BACKEND_PROXY

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiReadContract: jest.fn(),
  useWagmiChainId: jest.fn(),
}))

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('hooks/useTriggerOnTransactionType', () => ({
  useTriggerOnTransactionType: jest.fn(),
}))

jest.mock('hooks/useEthersSigner', () => ({
  useEthersSigner: jest.fn(),
}))

jest.mock('utils/signing', () => ({
  signTypedData: jest.fn(),
}))

jest.mock('uniswap/src/features/providers/createEthersProvider', () => ({
  createEthersProvider: jest.fn(() => null),
}))

const USDC = new Token(
  UniverseChainId.Mainnet,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  6,
  'USDC',
  'USD Coin',
)

describe('usePermitAllowance', () => {
  beforeAll(() => {
    env.REACT_APP_RPC_USE_BACKEND_PROXY = 'true'
  })

  afterAll(() => {
    if (savedRpcProxyFlag === undefined) {
      delete env.REACT_APP_RPC_USE_BACKEND_PROXY
    } else {
      env.REACT_APP_RPC_USE_BACKEND_PROXY = savedRpcProxyFlag
    }
  })

  beforeEach(() => {
    mocked(useWagmiReadContract).mockReturnValue(
      createMockUseReadContractSuccess(undefined, jest.fn()),
    )
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountDisconnected() as ReturnType<typeof useAccountWagmi>,
    )
    mocked(useWagmiChainId).mockReturnValue(UniverseChainId.Mainnet)
  })

  it('should return undefined fields when query is disabled (missing owner)', async () => {
    const { result } = await renderHookAndFlush(() =>
      usePermitAllowance(USDC, undefined, '0x0000000000000000000000000000000000000002'),
    )
    expect(result.current.permitAllowance).toBeUndefined()
    expect(result.current.expiration).toBeUndefined()
    expect(result.current.nonce).toBeUndefined()
  })

  it('should map readContract tuple to CurrencyAmount and nonce', async () => {
    mocked(useWagmiReadContract).mockReturnValue(
      createMockUseReadContractSuccess([123456n, 999n, 7n], jest.fn()),
    )

    const { result } = await renderHookAndFlush(() =>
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
    mocked(useWagmiChainId).mockReturnValue(UniverseChainId.Mainnet)
    mocked(useEthersSigner).mockReturnValue({} as unknown as JsonRpcSigner)
  })

  it('should call onPermitSignature after signTypedData succeeds', async () => {
    const onPermitSignature = jest.fn()
    const { result } = await renderHookAndFlush(() =>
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
    const { result } = await renderHookAndFlush(() =>
      useUpdatePermitAllowance(USDC, '0x0000000000000000000000000000000000000c0c', 0, jest.fn()),
    )

    await act(async () => {
      await expect(result.current()).rejects.toThrow('wallet not connected')
    })
  })

  it('should throw when token is missing', async () => {
    const { result } = await renderHookAndFlush(() =>
      useUpdatePermitAllowance(undefined, '0x0000000000000000000000000000000000000c0c', 0, jest.fn()),
    )

    await act(async () => {
      await expect(result.current()).rejects.toThrow('missing token')
    })
  })
})
