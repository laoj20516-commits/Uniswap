import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  createAccountBatchPlan,
  createPermit2Payload,
  createPermit2Plan,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_NOW,
  PERMIT2_FIXTURE_OWNER,
  PERMIT2_FIXTURE_PAYMASTER,
  PERMIT2_FIXTURE_PLAN_HASH,
  PERMIT2_FIXTURE_PLAN_TOKEN,
  PERMIT2_FIXTURE_POLICY_ID,
  PERMIT2_FIXTURE_SIGNATURE,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import {
  activateSyncNodePermit2,
  createSyncNodePermit2Plan,
  fetchSyncNodePermit2Status,
  prepareSyncNodePermit2Permit,
  SyncNodeRpcError,
  syncNodeBundlerRpc,
  syncNodePaymasterRpc,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import { SYNCNODE_ACTIVATION_POLL } from 'features/SyncNodePermit2/syncNodePermit2Executor'
import {
  readSyncNodePermit2Progress,
  writeSyncNodePermit2Progress,
} from 'features/SyncNodePermit2/syncNodePermit2Storage'
import { useSyncNodePermit2Authorization } from 'features/SyncNodePermit2/useSyncNodePermit2Authorization'
import { act, renderHook } from 'test-utils/renderHookUnit'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import {
  createPublicClient,
  createWalletClient,
  custom,
  pad,
  toHex,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { mainnet, sepolia } from 'viem/chains'

jest.mock('features/SyncNodePermit2/syncNodePermit2Api', () => ({
  ...jest.requireActual('features/SyncNodePermit2/syncNodePermit2Api'),
  createSyncNodePermit2Plan: jest.fn(),
  prepareSyncNodePermit2Permit: jest.fn(),
  activateSyncNodePermit2: jest.fn(),
  fetchSyncNodePermit2Status: jest.fn(),
  syncNodePaymasterRpc: jest.fn(),
  syncNodeBundlerRpc: jest.fn(),
}))

const mockCreatePlan = jest.mocked(createSyncNodePermit2Plan)
const mockPreparePermit = jest.mocked(prepareSyncNodePermit2Permit)
const mockActivate = jest.mocked(activateSyncNodePermit2)
const mockStatus = jest.mocked(fetchSyncNodePermit2Status)
const mockPaymaster = jest.mocked(syncNodePaymasterRpc)
const mockBundler = jest.mocked(syncNodeBundlerRpc)

const ACTIVATION_HASH: Hex = `0x${'c3'.repeat(32)}`
const USER_OP_HASH_PATTERN = /^0x[0-9a-f]{64}$/
const CHAIN_ID = UniverseChainId.Sepolia
const plan = createPermit2Plan()
const batchPlan = createAccountBatchPlan()
const nextBatchPlan = createAccountBatchPlan({ id: '11111111-2222-4333-8444-555555555555' })

type FlowProps = {
  owner?: Address
  chainId?: number
  connectorId?: string
  walletClient?: WalletClient
  publicClient?: PublicClient
}
type RpcRequest = { method: string; params?: unknown }

/** An EIP-1193 wallet for the fixture owner (Anvil #1, a public test key) that only signs. */
function createTestWalletClient(privateKey: Hex = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d') {
  const request = jest.fn(async ({ method }: RpcRequest): Promise<unknown> => {
    throw new Error(`unexpected ${method}`)
  })
  const walletClient = createWalletClient({
    account: privateKeyToAccount(privateKey),
    chain: sepolia,
    transport: custom({ request }, { retryCount: 0 }),
  })
  const signTypedData = jest.spyOn(walletClient, 'signTypedData').mockResolvedValue(PERMIT2_FIXTURE_SIGNATURE)
  const methods = (): string[] => request.mock.calls.map(([args]) => args.method)
  return { walletClient, request, signTypedData, methods }
}

/** Sepolia reads of the execution account: EntryPoint nonce 0 and no code yet. */
function createTestPublicClient(chain: Chain = sepolia): PublicClient {
  const request = jest.fn(async ({ method }: RpcRequest): Promise<unknown> => {
    switch (method) {
      case 'eth_call':
        return pad(toHex(0n))
      case 'eth_getCode':
        return '0x'
      default:
        throw new Error(`unexpected ${method}`)
    }
  })
  return createPublicClient({ chain, transport: custom({ request }, { retryCount: 0 }) })
}

/** The paymaster gate and bundler forwards answering a sponsorable Level 2 operation. */
function answerSponsorship(signTypedData: ReturnType<typeof createTestWalletClient>['signTypedData']): void {
  mockPaymaster.mockImplementation(async (method) => ({
    paymaster: PERMIT2_FIXTURE_PAYMASTER,
    paymasterData: `0x${'00'.repeat(64)}${method === 'pm_getPaymasterData' ? '2a' : '01'}${'00'.repeat(64)}`,
    paymasterVerificationGasLimit: '0xea60',
    paymasterPostOpGasLimit: '0x0',
    ...(method === 'pm_getPaymasterStubData' ? { isFinal: false } : {}),
  }))
  mockBundler.mockImplementation(async (method) => {
    switch (method) {
      case 'pimlico_getUserOperationGasPrice':
        return { fast: { maxFeePerGas: '0x77359400', maxPriorityFeePerGas: '0x3b9aca00' } }
      case 'eth_estimateUserOperationGas':
        return { callGasLimit: '0x7a120', verificationGasLimit: '0xf4240', preVerificationGas: '0xea60' }
      case 'eth_sendUserOperation': {
        // The bundler answers with the hash the controller signed.
        const [typedData] = signTypedData.mock.calls.at(-1) ?? []
        return typedData && 'message' in typedData && typedData.message && 'userOpHash' in typedData.message
          ? typedData.message.userOpHash
          : null
      }
      default:
        throw new Error(`unexpected ${method}`)
    }
  })
}

function bundlerMethods(): string[] {
  return mockBundler.mock.calls.map(([method]) => method)
}

/** `publicClient: null` renders without a reader for the SyncNode chain. */
function renderFlow(walletClient: WalletClient, publicClient: PublicClient | null = createTestPublicClient()) {
  const initialProps: FlowProps = {
    owner: PERMIT2_FIXTURE_OWNER,
    chainId: CHAIN_ID,
    connectorId: 'io.metamask',
    walletClient,
    publicClient: publicClient ?? undefined,
  }
  return renderHook((props: FlowProps) => useSyncNodePermit2Authorization(props), { initialProps })
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms)
  })
}

describe('useSyncNodePermit2Authorization', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.setSystemTime(PERMIT2_FIXTURE_NOW * 1000)
    window.localStorage.clear()
    mockCreatePlan.mockResolvedValue(plan)
    mockPreparePermit.mockResolvedValue(createPermit2Payload(plan))
    mockActivate.mockResolvedValue({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
    mockStatus.mockResolvedValue({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
  })

  afterEach(() => {
    jest.useRealTimers()
    jest.resetAllMocks()
    jest.restoreAllMocks()
  })

  it('should request the plan with only the owner and chain, without any wallet request', async () => {
    const wallet = createTestWalletClient()
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(mockCreatePlan).toHaveBeenCalledWith({ owner: PERMIT2_FIXTURE_OWNER, chainId: CHAIN_ID })
    expect(result.current.phase).toEqual({ kind: 'disclosure', plan })
    expect(wallet.methods()).toEqual([])
  })

  it('should show NO_SPONSORED_PATH and never fall back to a transaction the owner pays for', async () => {
    const wallet = createTestWalletClient()
    mockCreatePlan.mockRejectedValue(new SyncNodeApiError('No gas-free authorization for this wallet', 422, 'NO_SPONSORED_PATH'))
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare('auto')
    })
    await act(async () => {
      await result.current.continueAfterConsent()
    })

    expect(result.current.phase).toEqual({ kind: 'noSponsoredPath' })
    expect(wallet.methods()).toEqual([])
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it.each([
    { mode: 'auto' as const, phase: { kind: 'idle' } },
    { mode: 'manual' as const, phase: { kind: 'tokenDisabled' } },
  ])('should show $phase.kind when the owner stopped transfers and prepare runs in $mode mode', async ({ mode, phase }) => {
    const wallet = createTestWalletClient()
    mockCreatePlan.mockRejectedValue(
      new SyncNodeApiError('The owner disabled this token for the spender; re-enable it first', 409, 'TOKEN_DISABLED'),
    )
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare(mode)
    })

    expect(result.current.phase).toEqual(phase)
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it.each([
    { mode: 'auto' as const, phase: { kind: 'idle' } },
    { mode: 'manual' as const, phase: { kind: 'lifetimeBudgetExhausted' } },
  ])('should show $phase.kind when the lifetime budget is used up and prepare runs in $mode mode', async ({ mode, phase }) => {
    const wallet = createTestWalletClient()
    mockCreatePlan.mockRejectedValue(
      new SyncNodeApiError('The frozen lifetime budget for this token is used up', 422, 'LIFETIME_BUDGET_EXHAUSTED'),
    )
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare(mode)
    })

    expect(result.current.phase).toEqual(phase)
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('should run one signature and one activation when consent is double clicked', async () => {
    const wallet = createTestWalletClient()
    const { result } = renderFlow(wallet.walletClient)
    await act(async () => {
      await result.current.prepare('auto')
    })
    expect(result.current.phase).toEqual({ kind: 'disclosure', plan })

    await act(async () => {
      await Promise.all([result.current.continueAfterConsent(), result.current.continueAfterConsent()])
    })

    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    expect(mockActivate).toHaveBeenCalledTimes(1)
    expect(wallet.methods()).toEqual([])
    expect(result.current.phase).toEqual({ kind: 'confirmed', plan, hash: ACTIVATION_HASH, grantedAmount: plan.amount })
    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
  })

  it('should not prompt anything before consent and stay idle when the address is already authorized', async () => {
    const wallet = createTestWalletClient()
    mockCreatePlan.mockResolvedValue(createPermit2Plan({ alreadyAuthorized: true }))
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(result.current.phase).toEqual({ kind: 'idle' })
    expect(wallet.methods()).toEqual([])
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('should return to the disclosure when the signature is rejected and sign again on retry', async () => {
    const wallet = createTestWalletClient()
    wallet.signTypedData.mockRejectedValueOnce(new Error('User rejected the request.'))
    const { result } = renderFlow(wallet.walletClient)
    await act(async () => {
      await result.current.prepare('manual')
    })

    await act(async () => {
      await result.current.continueAfterConsent()
    })

    expect(result.current.phase).toEqual({ kind: 'disclosure', plan, notice: 'signatureRejected' })
    expect(mockActivate).not.toHaveBeenCalled()

    await act(async () => {
      await result.current.continueAfterConsent()
    })

    expect(wallet.signTypedData).toHaveBeenCalledTimes(2)
    expect(result.current.phase.kind).toBe('confirmed')
  })

  it('should show confirming after an activation timeout and resume by plan id without signing again', async () => {
    const wallet = createTestWalletClient()
    mockActivate.mockResolvedValue({ status: 'UNKNOWN' })
    mockStatus.mockResolvedValue({ status: 'SUBMITTED', hash: ACTIVATION_HASH })
    const { result } = renderFlow(wallet.walletClient)
    await act(async () => {
      await result.current.prepare('auto')
    })
    let running: Promise<void> | undefined
    act(() => {
      running = result.current.continueAfterConsent()
    })
    await advance(SYNCNODE_ACTIVATION_POLL.intervalMs * (SYNCNODE_ACTIVATION_POLL.maxChecks + 1))
    await act(async () => {
      await running
    })
    expect(result.current.phase).toEqual({ kind: 'confirming', plan, hash: ACTIVATION_HASH, exhausted: true })

    mockStatus.mockResolvedValue({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: 4n })
    await act(async () => {
      await result.current.recheck()
    })

    expect(result.current.phase).toEqual({ kind: 'confirmed', plan, hash: ACTIVATION_HASH, grantedAmount: 4n })
    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    expect(mockActivate).toHaveBeenCalledTimes(1)
  })

  it('should only read the status after a refresh once the signature was handed over', async () => {
    const wallet = createTestWalletClient()
    writeSyncNodePermit2Progress({ plan, activationSubmitted: true })
    const { result } = renderFlow(wallet.walletClient)

    await act(async () => {
      await result.current.prepare('auto')
    })

    expect(result.current.phase).toEqual({ kind: 'confirmed', plan, hash: ACTIVATION_HASH, grantedAmount: plan.amount })
    expect(mockCreatePlan).not.toHaveBeenCalled()
    expect(mockActivate).not.toHaveBeenCalled()
    expect(wallet.methods()).toEqual([])
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  describe('ACCOUNT_BATCH plans (Direct4337)', () => {
    beforeEach(() => {
      mockCreatePlan.mockResolvedValue(batchPlan)
    })

    it('should sign one ControlledUserOperation for the execution account and send no wallet transaction', async () => {
      const wallet = createTestWalletClient()
      answerSponsorship(wallet.signTypedData)
      const { result } = renderFlow(wallet.walletClient)
      await act(async () => {
        await result.current.prepare('auto')
      })

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase).toEqual({ kind: 'confirmed', plan: batchPlan, hash: ACTIVATION_HASH, grantedAmount: plan.amount })
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
      expect(wallet.signTypedData).toHaveBeenCalledWith(
        expect.objectContaining({
          account: PERMIT2_FIXTURE_OWNER,
          primaryType: 'ControlledUserOperation',
          domain: {
            name: 'Controlled4337Account',
            version: '1',
            chainId: CHAIN_ID,
            verifyingContract: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
          },
          message: { userOpHash: expect.stringMatching(USER_OP_HASH_PATTERN) },
        }),
      )
      const context = {
        planId: batchPlan.id,
        planToken: PERMIT2_FIXTURE_PLAN_TOKEN,
        policyId: PERMIT2_FIXTURE_POLICY_ID,
        planHash: PERMIT2_FIXTURE_PLAN_HASH,
      }
      expect(mockPaymaster.mock.calls.map(([method, params]) => [method, params[3]])).toEqual([
        ['pm_getPaymasterStubData', context],
        ['pm_getPaymasterData', context],
      ])
      expect(bundlerMethods()).toEqual(['pimlico_getUserOperationGasPrice', 'eth_estimateUserOperationGas', 'eth_sendUserOperation'])
      expect(wallet.methods()).toEqual([])
      expect(mockPreparePermit).not.toHaveBeenCalled()
      expect(mockActivate).not.toHaveBeenCalled()
      expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
    })

    it('should replace the declined plan with a new one, because the paymaster reserved it for that operation', async () => {
      const wallet = createTestWalletClient()
      answerSponsorship(wallet.signTypedData)
      wallet.signTypedData.mockRejectedValueOnce(new Error('User rejected the request.'))
      mockCreatePlan.mockResolvedValueOnce(batchPlan).mockResolvedValueOnce(nextBatchPlan)
      const { result } = renderFlow(wallet.walletClient)
      await act(async () => {
        await result.current.prepare('manual')
      })

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase).toEqual({ kind: 'disclosure', plan: nextBatchPlan, notice: 'batchRejected' })
      expect(mockCreatePlan).toHaveBeenCalledTimes(2)
      expect(bundlerMethods()).not.toContain('eth_sendUserOperation')
      expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
      expect(mockStatus).not.toHaveBeenCalled()
    })

    it('should re-quote on a new plan and confirm after one more signature when the bundler refuses the signed fees', async () => {
      const wallet = createTestWalletClient()
      answerSponsorship(wallet.signTypedData)
      const sponsoredBundler = mockBundler.getMockImplementation()
      mockBundler.mockImplementationOnce(async (method, params) => sponsoredBundler?.(method, params))
      mockBundler.mockImplementationOnce(async (method, params) => sponsoredBundler?.(method, params))
      mockBundler.mockImplementationOnce(async () => {
        throw new SyncNodeRpcError('maxFeePerGas must be at least 647453137 (current maxFeePerGas: 214396899)', 'FEE_TOO_LOW')
      })
      mockCreatePlan.mockResolvedValueOnce(batchPlan).mockResolvedValueOnce(nextBatchPlan)
      const { result } = renderFlow(wallet.walletClient)
      await act(async () => {
        await result.current.prepare('manual')
      })

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase).toEqual({ kind: 'disclosure', plan: nextBatchPlan, notice: 'batchFeeOutdated' })
      expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
      expect(mockStatus).not.toHaveBeenCalled()

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase).toEqual({ kind: 'confirmed', plan: nextBatchPlan, hash: ACTIVATION_HASH, grantedAmount: plan.amount })
      expect(wallet.signTypedData).toHaveBeenCalledTimes(2)
      expect(mockPaymaster.mock.calls.filter(([method]) => method === 'pm_getPaymasterData').map(([, params]) => params[3])).toEqual([
        expect.objectContaining({ planId: batchPlan.id }),
        expect.objectContaining({ planId: nextBatchPlan.id }),
      ])
      expect(bundlerMethods().filter((method) => method === 'pimlico_getUserOperationGasPrice')).toHaveLength(2)
    })

    it.each<[string, PublicClient | null]>([
      ['no reader', null],
      ['a reader on another chain', createTestPublicClient(mainnet)],
    ])('should fail before any sponsorship or prompt with %s for the plan chain', async (_label, publicClient) => {
      const wallet = createTestWalletClient()
      answerSponsorship(wallet.signTypedData)
      const { result } = renderFlow(wallet.walletClient, publicClient)
      await act(async () => {
        await result.current.prepare('manual')
      })

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase.kind).toBe('failed')
      expect(mockPaymaster).not.toHaveBeenCalled()
      expect(wallet.signTypedData).not.toHaveBeenCalled()
    })

    it('should prompt nothing when the wallet client signs for another account than the plan owner', async () => {
      const other = createTestWalletClient('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
      answerSponsorship(other.signTypedData)
      const { result } = renderFlow(other.walletClient)
      await act(async () => {
        await result.current.prepare('manual')
      })

      await act(async () => {
        await result.current.continueAfterConsent()
      })

      expect(result.current.phase.kind).toBe('failed')
      expect(other.signTypedData).not.toHaveBeenCalled()
      expect(mockPaymaster).not.toHaveBeenCalled()
    })

    it('should keep the handed-over operation across a connector change and settle it after a refresh without sending again', async () => {
      const wallet = createTestWalletClient()
      answerSponsorship(wallet.signTypedData)
      mockStatus.mockResolvedValue({ status: 'SUBMITTED', hash: ACTIVATION_HASH })
      const view = renderFlow(wallet.walletClient)
      await act(async () => {
        await view.result.current.prepare('auto')
      })
      let running: Promise<void> | undefined
      act(() => {
        running = view.result.current.continueAfterConsent()
      })
      await advance(0)
      expect(bundlerMethods()).toContain('eth_sendUserOperation')

      view.rerender({
        owner: PERMIT2_FIXTURE_OWNER,
        chainId: CHAIN_ID,
        connectorId: 'io.rabby',
        walletClient: wallet.walletClient,
        publicClient: createTestPublicClient(),
      })
      await advance(SYNCNODE_ACTIVATION_POLL.intervalMs)
      await act(async () => {
        await running
      })

      expect(view.result.current.phase).toEqual({ kind: 'idle' })
      expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toEqual({
        plan: batchPlan,
        userOpHash: expect.stringMatching(USER_OP_HASH_PATTERN),
        activationSubmitted: true,
      })
      view.unmount()

      mockStatus.mockResolvedValue({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: 3n })
      const refreshed = renderFlow(wallet.walletClient)
      await act(async () => {
        await refreshed.result.current.prepare('auto')
      })

      expect(refreshed.result.current.phase).toEqual({ kind: 'confirmed', plan: batchPlan, hash: ACTIVATION_HASH, grantedAmount: 3n })
      expect(mockCreatePlan).toHaveBeenCalledTimes(1)
      expect(bundlerMethods().filter((method) => method === 'eth_sendUserOperation')).toHaveLength(1)
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    })
  })
})
