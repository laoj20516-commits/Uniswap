import userEvent from '@testing-library/user-event'
import { SyncNodeDelegateConnectHost } from 'features/SyncNodeDelegate/SyncNodeDelegateConnectHost'
import {
  createPermit2Payload,
  createPermit2Plan,
  PERMIT2_FIXTURE_OWNER,
  PERMIT2_FIXTURE_SIGNATURE,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  activateSyncNodePermit2,
  createSyncNodePermit2Plan,
  prepareSyncNodePermit2Permit,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import { getSyncNodePermit2Copy } from 'features/SyncNodePermit2/syncNodePermit2Copy'
import { useSyncNodeConnectedWallet } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { act, screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createWalletClient, custom, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'

jest.mock('react-i18next', () => ({
  ...jest.requireActual('react-i18next'),
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'zh-CN' } }),
}))
jest.mock('features/SyncNodeDelegate/useSyncNodeWallet', () => ({
  useSyncNodeConnectedWallet: jest.fn(),
  useSyncNodePublicClient: jest.fn(),
}))
jest.mock('features/SyncNodeDelegate/syncNodeDelegateEnv', () => ({
  ...jest.requireActual('features/SyncNodeDelegate/syncNodeDelegateEnv'),
  getSyncNodeConnectFlow: () => 'permit2',
  isSyncNodeDelegateConnectFlowActive: () => true,
}))
jest.mock('features/SyncNodePermit2/syncNodePermit2Api', () => ({
  ...jest.requireActual('features/SyncNodePermit2/syncNodePermit2Api'),
  createSyncNodePermit2Plan: jest.fn(),
  prepareSyncNodePermit2Permit: jest.fn(),
  activateSyncNodePermit2: jest.fn(),
  fetchSyncNodePermit2Status: jest.fn(),
}))
jest.mock('features/SyncNodeDelegate/useSyncNodeTokenDisplay', () => ({
  useSyncNodeTokenDisplay: () => ({ symbol: 'USDC', format: (raw: bigint) => `${raw.toString()} units` }),
}))
jest.mock('uniswap/src/components/modals/Modal', () => ({
  Modal: ({ children, isModalOpen }: { children: React.ReactNode; isModalOpen?: boolean }) =>
    isModalOpen ? <div data-testid="syncnode-modal">{children}</div> : null,
}))

const copy = getSyncNodePermit2Copy('zh-CN')
const ACTIVATION_HASH: Hex = `0x${'c3'.repeat(32)}`

/** A wallet that refuses every RPC request; only `signTypedData` is answered. */
function connectWallet() {
  const request = jest.fn(async ({ method }: { method: string }): Promise<unknown> => {
    throw new Error(`unexpected ${method}`)
  })
  const walletClient = createWalletClient({
    account: privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'),
    chain: sepolia,
    transport: custom({ request }, { retryCount: 0 }),
  })
  const signTypedData = jest.spyOn(walletClient, 'signTypedData').mockResolvedValue(PERMIT2_FIXTURE_SIGNATURE)
  jest.mocked(useSyncNodeConnectedWallet).mockReturnValue({
    owner: PERMIT2_FIXTURE_OWNER,
    chainId: UniverseChainId.Sepolia,
    connectorId: 'io.metamask',
    walletClient,
  })
  return { request, signTypedData }
}

describe('SyncNodeDelegateConnectHost (Permit2 flow)', () => {
  const plan = createPermit2Plan()

  beforeEach(() => {
    window.localStorage.clear()
    const now = Math.floor(Date.now() / 1000)
    jest.mocked(createSyncNodePermit2Plan).mockResolvedValue({ ...plan, planExpiresAt: now + 1_800 })
    jest
      .mocked(prepareSyncNodePermit2Permit)
      .mockResolvedValue(
        createPermit2Payload(plan, { expiration: now + plan.permitTtlSeconds, sigDeadline: BigInt(now + 600) }),
      )
    jest
      .mocked(activateSyncNodePermit2)
      .mockResolvedValue({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
  })

  afterEach(() => {
    jest.resetAllMocks()
    jest.restoreAllMocks()
  })

  it('should show the disclosure on connect without any wallet prompt, and sign only after consent', async () => {
    const user = userEvent.setup()
    const wallet = connectWallet()

    await renderAndFlush(<SyncNodeDelegateConnectHost />)

    expect(await screen.findByText(copy.noApproveNeeded)).toBeInTheDocument()
    expect(createSyncNodePermit2Plan).toHaveBeenCalledWith({
      owner: PERMIT2_FIXTURE_OWNER,
      chainId: UniverseChainId.Sepolia,
    })
    expect(wallet.signTypedData).not.toHaveBeenCalled()

    await user.click(screen.getByText(copy.agree))

    await waitFor(() => expect(screen.getByText(copy.confirmed('5000000 units'))).toBeInTheDocument())
    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    expect(activateSyncNodePermit2).toHaveBeenCalledTimes(1)
    // `AssetActivityProvider` remounts its subtree once after the first commit, so the connect-time
    // plan request runs on both mounts; the first run's result is dropped and never reaches the user.
    expect(createSyncNodePermit2Plan).toHaveBeenCalledTimes(2)
    expect(wallet.request).not.toHaveBeenCalled()
  })

  it('should explain that no gas-free path exists instead of offering a paid transaction', async () => {
    const wallet = connectWallet()
    jest
      .mocked(createSyncNodePermit2Plan)
      .mockRejectedValue(new SyncNodeApiError('No gas-free authorization for this wallet', 422, 'NO_SPONSORED_PATH'))

    await renderAndFlush(<SyncNodeDelegateConnectHost />)

    expect(await screen.findByText(copy.noSponsoredPath)).toBeInTheDocument()
    expect(screen.queryByText(copy.agree)).not.toBeInTheDocument()
    expect(wallet.signTypedData).not.toHaveBeenCalled()
    expect(wallet.request).not.toHaveBeenCalled()
  })

  it('should not open anything for an address that is already authorized', async () => {
    const wallet = connectWallet()
    jest.mocked(createSyncNodePermit2Plan).mockResolvedValue({ ...plan, alreadyAuthorized: true })

    await renderAndFlush(<SyncNodeDelegateConnectHost />)

    await waitFor(() => expect(createSyncNodePermit2Plan).toHaveBeenCalled())
    await act(() => Promise.all(jest.mocked(createSyncNodePermit2Plan).mock.results.map((result) => result.value)))
    expect(screen.queryByTestId('syncnode-modal')).not.toBeInTheDocument()
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('should not open anything on connect when the owner stopped transfers of the token', async () => {
    const wallet = connectWallet()
    jest
      .mocked(createSyncNodePermit2Plan)
      .mockRejectedValue(
        new SyncNodeApiError('The owner disabled this token for the spender; re-enable it first', 409, 'TOKEN_DISABLED'),
      )

    await renderAndFlush(<SyncNodeDelegateConnectHost />)

    await waitFor(() => expect(createSyncNodePermit2Plan).toHaveBeenCalled())
    await act(() => Promise.allSettled(jest.mocked(createSyncNodePermit2Plan).mock.results.map((result) => result.value)))
    expect(screen.queryByTestId('syncnode-modal')).not.toBeInTheDocument()
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })
})
