import { renderHook } from '@testing-library/react'
import { useAccount } from 'hooks/useAccount'
import { mocked } from 'test-utils/mocked'
import {
  createMockWagmiAccountConnected,
  createMockWagmiAccountConnecting,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useSupportedChainIdWithConnector } from 'uniswap/src/features/chains/hooks/useSupportedChainId'
import { useAccount as useAccountWagmi, useChainId } from 'wagmi'

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useAccount: jest.fn(),
    useChainId: jest.fn(),
  }
})

jest.mock('uniswap/src/features/chains/hooks/useSupportedChainId', () => ({
  useSupportedChainIdWithConnector: jest.fn(),
}))

describe('useAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should expose supported chainId from useSupportedChainIdWithConnector', () => {
    const connector = createTestConnector({ id: 'io.metamask', name: 'MetaMask' })
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountConnected({
        address: '0x0000000000000000000000000000000000000123',
        chainId: 5,
        connector,
      }),
    )

    mocked(useChainId).mockReturnValue(1)

    mocked(useSupportedChainIdWithConnector).mockReturnValue(UniverseChainId.Mainnet)

    const { result } = renderHook(() => useAccount())

    expect(useSupportedChainIdWithConnector).toHaveBeenCalledWith(5, connector)
    expect(result.current.chainId).toBe(UniverseChainId.Mainnet)
    expect(result.current.address).toBe('0x0000000000000000000000000000000000000123')
  })

  it('should use useChainId fallback when wagmi account chainId is undefined', () => {
    mocked(useAccountWagmi).mockReturnValue(
      createMockWagmiAccountConnecting({
        address: '0x0000000000000000000000000000000000000abc',
      }),
    )

    mocked(useChainId).mockReturnValue(42161)

    mocked(useSupportedChainIdWithConnector).mockImplementation((id: number | undefined) => id)

    const { result } = renderHook(() => useAccount())

    expect(useSupportedChainIdWithConnector).toHaveBeenCalledWith(42161, undefined)
    expect(result.current.chainId).toBe(42161)
  })
})
