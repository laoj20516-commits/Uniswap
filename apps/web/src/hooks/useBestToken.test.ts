import {
  useBestAptosToken,
  useBestSolanaToken,
  useBestToken,
  useBestTronToken,
} from 'hooks/useBestToken'
import { mocked } from 'test-utils/mocked'
import { renderHook, waitFor } from 'test-utils/render'
import {
  createMockViemPublicClientStub,
  createMockWagmiAccountDisconnected,
} from 'test-utils/wagmiHookTestDoubles'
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

describe('useBestTronToken', () => {
  it('should prefer USDT over USDC when both have balance', () => {
    const usdt = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7'
    const usdc = 'THJ7R9k1nkLn3GwXp92rKHHRHb9zKHxfEt'
    const out = useBestTronToken({
      [usdt]: '1000000',
      [usdc]: '999999999999999999999999999999',
    })
    expect(out?.address).toBe(usdt)
    expect(out?.symbol).toBe('USDT')
  })

  it('should return undefined when no positive balances', () => {
    expect(useBestTronToken({})).toBeUndefined()
    expect(useBestTronToken({ '0xabc': '0' })).toBeUndefined()
  })
})

describe('useBestSolanaToken', () => {
  it('should return undefined when balances map is empty', () => {
    expect(useBestSolanaToken({})).toBeUndefined()
  })
})

describe('useBestAptosToken', () => {
  it('should return undefined when no token has balance', () => {
    expect(useBestAptosToken({})).toBeUndefined()
  })
})

describe('useBestToken', () => {
  beforeEach(() => {
    mocked(useAccount).mockReturnValue(createMockWagmiAccountDisconnected() as ReturnType<typeof useAccount>)
    mocked(useChainId).mockReturnValue(1)
    mocked(usePublicClient).mockReturnValue(
      createMockViemPublicClientStub({
        multicall: jest.fn().mockResolvedValue([]),
      }),
    )
  })

  it('should clear best token and balances when wallet is not connected', async () => {
    const { result } = renderHook(() => useBestToken())

    await waitFor(() => {
      expect(result.current.loading).toBe(false)
    })

    expect(result.current.bestToken).toBeNull()
    expect(result.current.balances).toEqual({})
    expect(result.current.error).toBeNull()
  })
})
