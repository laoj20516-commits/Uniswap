import {
  PERMIT2_FIXTURE_OWNER,
  PERMIT2_FIXTURE_PERMIT2,
  PERMIT2_FIXTURE_SPENDER,
  PERMIT2_FIXTURE_TOKEN,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import {
  syncNodePermit2LockdownCall,
  syncNodeStopTransfersCall,
  useSyncNodeOwnerTransaction,
} from 'features/SyncNodePermit2/useSyncNodeOwnerTransaction'
import { act, renderHook } from 'test-utils/renderHookUnit'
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

const HASH: Hex = `0x${'d4'.repeat(32)}`

function clients() {
  const walletClient = createWalletClient({
    account: privateKeyToAccount('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'),
    chain: sepolia,
    transport: custom({ request: jest.fn() }),
  })
  const publicClient = createPublicClient({ chain: sepolia, transport: custom({ request: jest.fn() }) })
  const sendTransaction = jest.spyOn(walletClient, 'sendTransaction').mockResolvedValue(HASH)
  const waitForReceipt = jest.spyOn(publicClient, 'waitForTransactionReceipt')
  return { walletClient, publicClient, sendTransaction, waitForReceipt }
}

function receipt(status: TransactionReceipt['status']): TransactionReceipt {
  return {
    blockHash: HASH,
    blockNumber: 1n,
    contractAddress: null,
    cumulativeGasUsed: 1n,
    effectiveGasPrice: 1n,
    from: PERMIT2_FIXTURE_OWNER,
    gasUsed: 1n,
    logs: [],
    logsBloom: '0x',
    status,
    to: PERMIT2_FIXTURE_SPENDER,
    transactionHash: HASH,
    transactionIndex: 0,
    type: 'eip1559',
  }
}

describe('owner control calls', () => {
  it('should stop transfers with setTokenDisabled(token, true) sent to the spender', () => {
    const call = syncNodeStopTransfersCall({ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER })

    expect(call.to).toBe(PERMIT2_FIXTURE_SPENDER)
    const decoded = decodeFunctionData({
      abi: parseAbi(['function setTokenDisabled(address token, bool disabled)']),
      data: call.data,
    })
    expect(decoded.functionName).toBe('setTokenDisabled')
    expect(decoded.args).toEqual([PERMIT2_FIXTURE_TOKEN, true])
  })

  it('should call Permit2.lockdown for exactly the token and spender', () => {
    const call = syncNodePermit2LockdownCall({
      chainId: UniverseChainId.Sepolia,
      token: PERMIT2_FIXTURE_TOKEN,
      spender: PERMIT2_FIXTURE_SPENDER,
    })

    expect(call.to).toBe(PERMIT2_FIXTURE_PERMIT2)
    const decoded = decodeFunctionData({
      abi: parseAbi(['function lockdown((address token, address spender)[] approvals)']),
      data: call.data,
    })
    expect(decoded.args).toEqual([[{ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER }]])
  })
})

describe('useSyncNodeOwnerTransaction', () => {
  const stop = syncNodeStopTransfersCall({ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  function renderOwnerTransaction(c: ReturnType<typeof clients>) {
    return renderHook(
      () =>
        useSyncNodeOwnerTransaction({
          owner: PERMIT2_FIXTURE_OWNER,
          chainId: UniverseChainId.Sepolia,
          walletClient: c.walletClient,
          publicClient: c.publicClient,
        }),
      { strictMode: false },
    )
  }

  it('should send the call from the owner and confirm only after a successful receipt', async () => {
    const c = clients()
    c.waitForReceipt.mockResolvedValue(receipt('success'))
    const { result } = renderOwnerTransaction(c)

    await act(async () => {
      await Promise.all([result.current.send(stop), result.current.send(stop)])
    })

    expect(c.sendTransaction).toHaveBeenCalledTimes(1)
    expect(c.sendTransaction).toHaveBeenCalledWith(
      expect.objectContaining({ account: PERMIT2_FIXTURE_OWNER, to: stop.to, data: stop.data, value: 0n }),
    )
    expect(result.current.state).toEqual({ kind: 'confirmed', hash: HASH })
  })

  it('should keep a transaction without a receipt pending rather than failed', async () => {
    const c = clients()
    c.waitForReceipt.mockRejectedValue(new Error('Timed out while waiting for transaction'))
    const { result } = renderOwnerTransaction(c)

    await act(async () => {
      await result.current.send(stop)
    })

    expect(result.current.state).toEqual({ kind: 'pending', hash: HASH })
  })

  it('should report a reverted transaction as failed', async () => {
    const c = clients()
    c.waitForReceipt.mockResolvedValue(receipt('reverted'))
    const { result } = renderOwnerTransaction(c)

    await act(async () => {
      await result.current.send(stop)
    })

    expect(result.current.state.kind).toBe('failed')
  })

  it('should return to idle without waiting when the owner rejects in the wallet', async () => {
    const c = clients()
    c.sendTransaction.mockRejectedValueOnce(new Error('User rejected the request.'))
    const { result } = renderOwnerTransaction(c)

    await act(async () => {
      await result.current.send(stop)
    })

    expect(result.current.state).toEqual({ kind: 'idle' })
    expect(c.waitForReceipt).not.toHaveBeenCalled()
  })
})
