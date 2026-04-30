import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { useAccount } from 'hooks/useAccount'
import { mocked } from 'test-utils/mocked'
import {
  createMockWagmiAccountConnected,
  createMockWagmiAccountConnecting,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { useWagmiAccount, useWagmiChainId } from 'hooks/wagmiHooks'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { useSupportedChainIdWithConnector } from 'uniswap/src/features/chains/hooks/useSupportedChainId'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiAccount: jest.fn(),
  useWagmiChainId: jest.fn(),
}))

jest.mock('uniswap/src/features/chains/hooks/useSupportedChainId', () => ({
  useSupportedChainIdWithConnector: jest.fn(),
}))

describe('useAccount', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should expose supported chainId from useSupportedChainIdWithConnector', async () => {
    const connector = createTestConnector({ id: 'io.metamask', name: 'MetaMask' })
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountConnected({
        address: '0x0000000000000000000000000000000000000123',
        chainId: 5,
        connector,
      }),
    )

    mocked(useWagmiChainId).mockReturnValue(1)

    mocked(useSupportedChainIdWithConnector).mockReturnValue(UniverseChainId.Mainnet)

    const { result } = await renderHookAndFlush(() => useAccount())

    expect(useSupportedChainIdWithConnector).toHaveBeenCalledWith(5, connector)
    expect(result.current.chainId).toBe(UniverseChainId.Mainnet)
    expect(result.current.address).toBe('0x0000000000000000000000000000000000000123')
  })

  it('should use useChainId fallback when wagmi account chainId is undefined', async () => {
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountConnecting({
        address: '0x0000000000000000000000000000000000000abc',
      }),
    )

    mocked(useWagmiChainId).mockReturnValue(42161)

    mocked(useSupportedChainIdWithConnector).mockImplementation((id: number | undefined) => id)

    const { result } = await renderHookAndFlush(() => useAccount())

    expect(useSupportedChainIdWithConnector).toHaveBeenCalledWith(42161, undefined)
    expect(result.current.chainId).toBe(42161)
  })
})
