import userEvent from '@testing-library/user-event'
import { SyncNodeDelegateSettings } from 'features/SyncNodeDelegate/SyncNodeDelegateSettings'
import { fetchSyncNodePullAuthorization } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import { createPullAuthorization } from 'features/SyncNodeDelegate/syncNodeDelegate.fixtures'
import { getSyncNodeDelegateCopy } from 'features/SyncNodeDelegate/syncNodeDelegateCopy'
import { useSyncNodeConnectedWallet, useSyncNodePublicClient } from 'features/SyncNodeDelegate/useSyncNodeWallet'
import { fetchSyncNodeExecutionAccount } from 'features/SyncNodePermit2/syncNodePermit2Api'
import {
  createExecutionAccount,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_OWNER,
  PERMIT2_FIXTURE_SPENDER,
  PERMIT2_FIXTURE_TOKEN,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import { getSyncNodePermit2Copy } from 'features/SyncNodePermit2/syncNodePermit2Copy'
import { screen, waitFor } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createPublicClient,
  createWalletClient,
  custom,
  decodeFunctionData,
  parseAbi,
  type Hex,
  type TransactionReceipt,
} from 'viem'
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
jest.mock('features/SyncNodeDelegate/syncNodeDelegateApi', () => ({
  ...jest.requireActual('features/SyncNodeDelegate/syncNodeDelegateApi'),
  fetchSyncNodePullAuthorization: jest.fn(),
}))
jest.mock('features/SyncNodePermit2/syncNodePermit2Api', () => ({
  ...jest.requireActual('features/SyncNodePermit2/syncNodePermit2Api'),
  fetchSyncNodeExecutionAccount: jest.fn(),
}))
jest.mock('features/SyncNodeDelegate/useSyncNodeTokenDisplay', () => ({
  useSyncNodeTokenDisplay: () => ({ symbol: 'USDC', format: (raw: bigint) => `${raw.toString()} units` }),
}))
jest.mock('uniswap/src/components/modals/Modal', () => ({
  Modal: ({ children, isModalOpen }: { children: React.ReactNode; isModalOpen?: boolean }) =>
    isModalOpen ? <div data-testid="syncnode-modal">{children}</div> : null,
}))

const copy = getSyncNodeDelegateCopy('zh-CN')
const permit2Copy = getSyncNodePermit2Copy('zh-CN')
const STOP_HASH: Hex = `0x${'e5'.repeat(32)}`

const activeAuthorization = createPullAuthorization({
  token: PERMIT2_FIXTURE_TOKEN,
  spender: PERMIT2_FIXTURE_SPENDER,
  source: 'PERMIT2',
  permit2Amount: 5_000_000n,
  permit2Expiration: 1_800_000_000n + 30n * 86_400n,
  pullableNow: 1_000_000n,
})

function successReceipt(): TransactionReceipt {
  return {
    blockHash: STOP_HASH,
    blockNumber: 1n,
    contractAddress: null,
    cumulativeGasUsed: 1n,
    effectiveGasPrice: 1n,
    from: PERMIT2_FIXTURE_OWNER,
    gasUsed: 1n,
    logs: [],
    logsBloom: '0x',
    status: 'success',
    to: PERMIT2_FIXTURE_SPENDER,
    transactionHash: STOP_HASH,
    transactionIndex: 0,
    type: 'eip1559',
  }
}

function connectWallet() {
  const walletClient = createWalletClient({
    account: privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'),
    chain: sepolia,
    transport: custom({ request: jest.fn() }),
  })
  const publicClient = createPublicClient({ chain: sepolia, transport: custom({ request: jest.fn() }) })
  const sendTransaction = jest.spyOn(walletClient, 'sendTransaction').mockResolvedValue(STOP_HASH)
  const signTypedData = jest.spyOn(walletClient, 'signTypedData')
  jest.spyOn(publicClient, 'getCode').mockResolvedValue(undefined)
  const waitForReceipt = jest.spyOn(publicClient, 'waitForTransactionReceipt').mockResolvedValue(successReceipt())
  jest.mocked(useSyncNodeConnectedWallet).mockReturnValue({
    owner: PERMIT2_FIXTURE_OWNER,
    chainId: UniverseChainId.Sepolia,
    connectorId: 'io.metamask',
    walletClient,
  })
  jest.mocked(useSyncNodePublicClient).mockReturnValue(publicClient)
  return { sendTransaction, signTypedData, waitForReceipt }
}

describe('SyncNodeDelegateSettings (Permit2 flow)', () => {
  afterEach(() => {
    jest.resetAllMocks()
    jest.restoreAllMocks()
  })

  it('should stop transfers with setTokenDisabled(token, true) from the owner, then show the stopped status', async () => {
    const user = userEvent.setup()
    const wallet = connectWallet()
    jest
      .mocked(fetchSyncNodePullAuthorization)
      .mockImplementation(async () =>
        wallet.sendTransaction.mock.calls.length > 0 ? { ...activeAuthorization, tokenDisabled: true } : activeAuthorization,
      )

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(copy.settings.active)).toBeInTheDocument()
    expect(screen.getByText(permit2Copy.settings.stopNote(PERMIT2_FIXTURE_SPENDER))).toBeInTheDocument()
    expect(wallet.sendTransaction).not.toHaveBeenCalled()

    await user.click(screen.getByText(permit2Copy.settings.stop))

    await waitFor(() => expect(screen.getByText(permit2Copy.settings.stopped)).toBeInTheDocument())
    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1)
    const sent = wallet.sendTransaction.mock.calls[0]?.[0]
    expect(sent).toMatchObject({ account: PERMIT2_FIXTURE_OWNER, to: PERMIT2_FIXTURE_SPENDER, value: 0n })
    const decoded = decodeFunctionData({
      abi: parseAbi(['function setTokenDisabled(address token, bool disabled)']),
      data: sent?.data ?? '0x',
    })
    expect(decoded.args).toEqual([PERMIT2_FIXTURE_TOKEN, true])
    expect(wallet.signTypedData).not.toHaveBeenCalled()

    expect(await screen.findByText(copy.settings.disabled)).toBeInTheDocument()
    expect(screen.queryByText(permit2Copy.settings.stop)).not.toBeInTheDocument()
  })

  it('should offer no stop button once the token is already disabled', async () => {
    connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue({ ...activeAuthorization, tokenDisabled: true })

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(copy.settings.disabled)).toBeInTheDocument()
    expect(screen.queryByText(permit2Copy.settings.stop)).not.toBeInTheDocument()
    expect(screen.queryByText(permit2Copy.settings.walletProtectionNote)).not.toBeInTheDocument()
  })

  it('should warn about the wallet protection rewrite under every owner-paid action', async () => {
    connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(activeAuthorization)

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(permit2Copy.settings.stop)).toBeInTheDocument()
    expect(screen.getByText(permit2Copy.settings.revoke)).toBeInTheDocument()
    expect(screen.getAllByText(permit2Copy.settings.walletProtectionNote)).toHaveLength(2)
  })

  it('should revoke an EIP-2612 authorization with approve(spender, 0) on the token, not a Permit2 lockdown', async () => {
    const user = userEvent.setup()
    const wallet = connectWallet()
    const erc2612Authorization = createPullAuthorization({
      token: PERMIT2_FIXTURE_TOKEN,
      spender: PERMIT2_FIXTURE_SPENDER,
      source: 'ERC20_ALLOWANCE',
      erc2612Allowance: 5_000_000n,
      erc2612Expiration: 1_800_000_000n + 30n * 86_400n,
      pullableNow: 1_000_000n,
    })
    jest
      .mocked(fetchSyncNodePullAuthorization)
      .mockImplementation(async () =>
        wallet.sendTransaction.mock.calls.length > 0
          ? { ...erc2612Authorization, erc2612Allowance: 0n }
          : erc2612Authorization,
      )

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(copy.settings.active)).toBeInTheDocument()
    expect(screen.getByText(permit2Copy.settings.revokeAllowanceNote)).toBeInTheDocument()
    expect(screen.queryByText(permit2Copy.settings.revoke)).not.toBeInTheDocument()

    await user.click(screen.getByText(permit2Copy.settings.revokeAllowance))

    await waitFor(() => expect(screen.getByText(permit2Copy.settings.revokedAllowance)).toBeInTheDocument())
    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1)
    const sent = wallet.sendTransaction.mock.calls[0]?.[0]
    expect(sent).toMatchObject({ account: PERMIT2_FIXTURE_OWNER, to: PERMIT2_FIXTURE_TOKEN, value: 0n })
    const decoded = decodeFunctionData({
      abi: parseAbi(['function approve(address spender, uint256 amount)']),
      data: sent?.data ?? '0x',
    })
    expect(decoded.args).toEqual([PERMIT2_FIXTURE_SPENDER, 0n])
    expect(wallet.signTypedData).not.toHaveBeenCalled()
    expect(await screen.findByText(copy.settings.inactive)).toBeInTheDocument()
  })

  it('should offer no stop button when nothing was ever authorized', async () => {
    connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(createPullAuthorization())

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(copy.settings.inactive)).toBeInTheDocument()
    expect(screen.queryByText(permit2Copy.settings.stop)).not.toBeInTheDocument()
  })
})

describe('SyncNodeDelegateSettings (Level 2 execution account)', () => {
  const accountCopy = permit2Copy.settings.executionAccount
  const cleared = { balance: 0n, permit2TokenAllowance: 0n, permit2Amount: 0n, permit2Expiration: 0n, pullableNow: 0n }

  afterEach(() => {
    jest.resetAllMocks()
    jest.restoreAllMocks()
  })

  it('should send emergencyExit from the controller to its execution account, then show the exited status', async () => {
    const user = userEvent.setup()
    const wallet = connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(createPullAuthorization())
    jest
      .mocked(fetchSyncNodeExecutionAccount)
      .mockImplementation(async () =>
        wallet.sendTransaction.mock.calls.length > 0 ? createExecutionAccount(cleared) : createExecutionAccount(),
      )

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(accountCopy.title)).toBeInTheDocument()
    expect(screen.getByText(`${accountCopy.address}: ${PERMIT2_FIXTURE_EXECUTION_ACCOUNT}`)).toBeInTheDocument()
    expect(screen.getByText(`${accountCopy.balance}: 19000000 units`)).toBeInTheDocument()
    expect(screen.getByText(`${copy.settings.pullableNow}: 1000000 units`)).toBeInTheDocument()
    expect(screen.getByText(accountCopy.exitNote(PERMIT2_FIXTURE_EXECUTION_ACCOUNT))).toBeInTheDocument()
    expect(wallet.sendTransaction).not.toHaveBeenCalled()

    await user.click(screen.getByText(accountCopy.exit))

    await waitFor(() => expect(screen.getByText(accountCopy.exited)).toBeInTheDocument())
    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1)
    const sent = wallet.sendTransaction.mock.calls[0]?.[0]
    expect(sent).toMatchObject({ account: PERMIT2_FIXTURE_OWNER, to: PERMIT2_FIXTURE_EXECUTION_ACCOUNT, value: 0n })
    const decoded = decodeFunctionData({
      abi: parseAbi(['function emergencyExit(address[] tokens, address[] spenders)']),
      data: sent?.data ?? '0x',
    })
    expect(decoded.args).toEqual([[PERMIT2_FIXTURE_TOKEN], [PERMIT2_FIXTURE_SPENDER]])
    expect(wallet.signTypedData).not.toHaveBeenCalled()

    expect(await screen.findByText(`${accountCopy.balance}: 0 units`)).toBeInTheDocument()
    expect(screen.queryByText(accountCopy.exit)).not.toBeInTheDocument()
  })

  it('should show the exit failure and send nothing else when the exit transaction reverts', async () => {
    const user = userEvent.setup()
    const wallet = connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(createPullAuthorization())
    jest.mocked(fetchSyncNodeExecutionAccount).mockResolvedValue(createExecutionAccount())
    wallet.waitForReceipt.mockResolvedValue({ ...successReceipt(), status: 'reverted' })

    await renderAndFlush(<SyncNodeDelegateSettings />)
    await user.click(await screen.findByText(accountCopy.exit))

    expect(await screen.findByText(`Transaction ${STOP_HASH} reverted`)).toBeInTheDocument()
    expect(screen.queryByText(accountCopy.exited)).not.toBeInTheDocument()
    expect(wallet.sendTransaction).toHaveBeenCalledTimes(1)
  })

  it('should offer no exit once the account has no allowance, approval or tokens left', async () => {
    connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(createPullAuthorization())
    jest.mocked(fetchSyncNodeExecutionAccount).mockResolvedValue(createExecutionAccount(cleared))

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(accountCopy.nothingToExit)).toBeInTheDocument()
    expect(screen.queryByText(accountCopy.exit)).not.toBeInTheDocument()
  })

  it('should show no execution account section when the controller has no deployed account', async () => {
    connectWallet()
    jest.mocked(fetchSyncNodePullAuthorization).mockResolvedValue(createPullAuthorization())
    jest.mocked(fetchSyncNodeExecutionAccount).mockResolvedValue({
      deployed: false,
      controller: PERMIT2_FIXTURE_OWNER,
      executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    })

    await renderAndFlush(<SyncNodeDelegateSettings />)

    expect(await screen.findByText(copy.settings.inactive)).toBeInTheDocument()
    expect(screen.queryByText(accountCopy.title)).not.toBeInTheDocument()
    expect(fetchSyncNodeExecutionAccount).toHaveBeenCalledWith(PERMIT2_FIXTURE_OWNER)
  })
})
