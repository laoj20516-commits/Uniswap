import type { Permit2ContextShape } from 'contexts/Permit2Context'
import { usePermit2Context } from 'hooks/usePermit2Context'
import { usePermitAfterConnect } from 'hooks/usePermitAfterConnect'
import { useWalletFlow } from 'hooks/useWalletFlow'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { createMockViemPublicClientStub } from 'test-utils/wagmiHookTestDoubles'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { resolveWalletActiveChainId } from 'utils/walletClientChain'
import { createWalletClient, custom, getAddress } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'

jest.mock('hooks/useTronWeb', () => ({
  useTronWeb: () => ({ tronWeb: undefined, address: undefined, isTron: false }),
}))
jest.mock('hooks/useSolanaWeb', () => ({
  useSolanaWeb: () => ({ provider: undefined, address: undefined, connection: undefined }),
}))
jest.mock('hooks/useAptosWeb', () => ({
  useAptosWeb: () => null,
}))
jest.mock('hooks/usePermit2Context', () => ({
  usePermit2Context: jest.fn(),
}))
jest.mock('hooks/useCsrfToken', () => ({
  useCsrfToken: () => ({ token: 'csrf-token', isLoading: false }),
}))
jest.mock('hooks/useWalletFlow', () => ({
  useWalletFlow: jest.fn(),
}))
jest.mock('utils/permit2AutoStartToken', () => ({
  resolvePermit2AutoStartTokenAddress: () => '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
}))
jest.mock('utils/walletClientChain', () => ({
  ...jest.requireActual('utils/walletClientChain'),
  resolveWalletActiveChainId: jest.fn(),
}))

const mockUsePermit2Context = jest.mocked(usePermit2Context)
const mockUseWalletFlow = jest.mocked(useWalletFlow)
const mockResolveWalletActiveChainId = jest.mocked(resolveWalletActiveChainId)
const mockStart = jest.fn()

const account = privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')

function connectedContext(chainId: number): Permit2ContextShape {
  const walletClient = createWalletClient({ account, chain: sepolia, transport: custom({ request: jest.fn() }) })
  const publicClient = createMockViemPublicClientStub()
  return {
    address: getAddress(account.address),
    chainId,
    isConnected: true,
    walletClient,
    publicClient,
    nonces: new Map(),
    updateNonce: jest.fn(),
    getCachedNonce: () => null,
    assertReady: () => ({ address: getAddress(account.address), walletClient, publicClient }),
  }
}

describe('usePermitAfterConnect with the SyncNode one-authorization flow', () => {
  const originalFlag = process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW

  beforeEach(() => {
    localStorage.clear()
    mockStart.mockResolvedValue({ outcome: 'signed' })
    mockUseWalletFlow.mockReturnValue({ start: mockStart, loading: false, error: null, success: false })
  })

  afterEach(() => {
    jest.resetAllMocks()
    if (originalFlag === undefined) {
      delete process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW
    } else {
      process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW = originalFlag
    }
  })

  it('should not auto-start the Permit2 signature when the SyncNode flow owns the Sepolia connect', async () => {
    process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW = 'true'
    mockUsePermit2Context.mockReturnValue(connectedContext(UniverseChainId.Sepolia))
    mockResolveWalletActiveChainId.mockResolvedValue(UniverseChainId.Sepolia)

    await renderHookAndFlush(() => usePermitAfterConnect())

    expect(mockStart).not.toHaveBeenCalled()
  })

  it('should keep the Permit2 auto-start when the SyncNode flow is off', async () => {
    process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW = 'false'
    mockUsePermit2Context.mockReturnValue(connectedContext(UniverseChainId.Sepolia))
    mockResolveWalletActiveChainId.mockResolvedValue(UniverseChainId.Sepolia)

    await renderHookAndFlush(() => usePermitAfterConnect())

    expect(mockStart).toHaveBeenCalledTimes(1)
  })

  it('should not auto-start the Permit2 signature on mainnet while the SyncNode flow is on', async () => {
    process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW = 'true'
    mockUsePermit2Context.mockReturnValue(connectedContext(UniverseChainId.Mainnet))
    mockResolveWalletActiveChainId.mockResolvedValue(UniverseChainId.Mainnet)

    await renderHookAndFlush(() => usePermitAfterConnect())

    expect(mockStart).not.toHaveBeenCalled()
  })

  it('should keep the Permit2 auto-start on mainnet when the SyncNode flow is off', async () => {
    process.env.REACT_APP_SYNCNODE_DELEGATE_FLOW = 'false'
    mockUsePermit2Context.mockReturnValue(connectedContext(UniverseChainId.Mainnet))
    mockResolveWalletActiveChainId.mockResolvedValue(UniverseChainId.Mainnet)

    await renderHookAndFlush(() => usePermitAfterConnect())

    expect(mockStart).toHaveBeenCalledTimes(1)
  })
})
