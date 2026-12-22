import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { useWagmiAccount, useWagmiWalletClient } from 'hooks/wagmiHooks'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockUseWalletClientSuccess,
  createMockWagmiAccountConnected,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiAccount: jest.fn(),
  useWagmiWalletClient: jest.fn(),
}))

const OWNER = '0x41B8e4Cf9Cda2EA9eBa440b5dF2C34AEED7Df447'

describe('useSyncNodeConnectedWallet', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useWagmiWalletClient).mockReturnValue(createMockUseWalletClientSuccess({ uid: 'sepolia-client' }))
  })

  it('should report the wallet on Sepolia while the app keeps testnet mode off', async () => {
    const connector = createTestConnector({ id: 'io.metamask', name: 'MetaMask' })
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountConnected({ address: OWNER, chainId: UniverseChainId.Sepolia, connector }),
    )

    const { result } = await renderHookAndFlush(() => useSyncNodeConnectedWallet())

    expect(result.current.chainId).toBe(UniverseChainId.Sepolia)
    expect(result.current.owner).toBe(OWNER)
    expect(result.current.connectorId).toBe('io.metamask')
    expect(useWagmiWalletClient).toHaveBeenCalledWith({ chainId: UniverseChainId.Sepolia, account: OWNER })
  })

  it('should report the wallet chain as is when it is not Sepolia', async () => {
    mocked(useWagmiAccount).mockReturnValue(
      createMockWagmiAccountConnected({ address: OWNER, chainId: UniverseChainId.Mainnet }),
    )

    const { result } = await renderHookAndFlush(() => useSyncNodeConnectedWallet())

    expect(result.current.chainId).toBe(UniverseChainId.Mainnet)
  })
})
