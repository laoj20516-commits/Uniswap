import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  activateCall,
  createAccountBatch,
  createAccountBatchPlan,
  createErc2612Payload,
  createErc2612Plan,
  createPermit2Payload,
  createPermit2Plan,
  erc20ApproveCall,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_NOW,
  PERMIT2_FIXTURE_PAYMASTER,
  PERMIT2_FIXTURE_SIGNATURE,
  permit2ApproveCall,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import { controlledUserOperationTypedData } from 'features/SyncNodePermit2/controlled4337Account'
import type { SyncNodeDirect4337Chain, SyncNodePreparedUserOperation } from 'features/SyncNodePermit2/syncNodeDirect4337'
import {
  SYNCNODE_RPC_MALFORMED,
  SyncNodeRpcError,
  type SyncNodeAccountCall,
  type SyncNodePermit2Payload,
  type SyncNodePermit2Plan,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import {
  continueAfterConsent,
  SYNCNODE_ACTIVATION_POLL,
  SyncNodeWalletChangedError,
  type SyncNodePermit2ExecutorApi,
  type SyncNodePermit2ExecutorDeps,
  type SyncNodeSignatureTypedData,
} from 'features/SyncNodePermit2/syncNodePermit2Executor'
import type { SyncNodePermit2Progress } from 'features/SyncNodePermit2/syncNodePermit2Storage'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import type { Hex } from 'viem'

const ACTIVATION_HASH: Hex = `0x${'c3'.repeat(32)}`
const USER_OP_HASH: Hex = `0x${'d4'.repeat(32)}`
const REJECTED = new Error('User rejected the request')

function preparedOperation(): SyncNodePreparedUserOperation {
  return {
    userOperation: {
      sender: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
      nonce: 0n,
      callData: '0x34fcd5be',
      callGasLimit: 500_000n,
      verificationGasLimit: 1_000_000n,
      preVerificationGas: 60_000n,
      maxFeePerGas: 2_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      paymaster: PERMIT2_FIXTURE_PAYMASTER,
      paymasterVerificationGasLimit: 60_000n,
      paymasterPostOpGasLimit: 0n,
      paymasterData: '0x',
      signature: '0x',
    },
    userOpHash: USER_OP_HASH,
    typedData: controlledUserOperationTypedData({
      account: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
      chainId: UniverseChainId.Sepolia,
      userOpHash: USER_OP_HASH,
    }),
  }
}

function setup(input: { plan?: SyncNodePermit2Plan; payload?: SyncNodePermit2Payload; progress?: Partial<SyncNodePermit2Progress> } = {}) {
  const plan = input.plan ?? createPermit2Plan()
  const calls: string[] = []
  const api = {
    preparePermit: jest.fn<ReturnType<SyncNodePermit2ExecutorApi['preparePermit']>, Parameters<SyncNodePermit2ExecutorApi['preparePermit']>>(
      async () => {
        calls.push('preparePermit')
        return input.payload ?? createPermit2Payload(plan)
      },
    ),
    activate: jest.fn<ReturnType<SyncNodePermit2ExecutorApi['activate']>, Parameters<SyncNodePermit2ExecutorApi['activate']>>(
      async () => {
        calls.push('activate')
        return { status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: plan.amount }
      },
    ),
    status: jest.fn<ReturnType<SyncNodePermit2ExecutorApi['status']>, Parameters<SyncNodePermit2ExecutorApi['status']>>(
      async () => {
        calls.push('status')
        return { status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: plan.amount }
      },
    ),
    prepareUserOperation: jest.fn<
      ReturnType<SyncNodePermit2ExecutorApi['prepareUserOperation']>,
      Parameters<SyncNodePermit2ExecutorApi['prepareUserOperation']>
    >(async () => {
      calls.push('prepareUserOperation')
      return preparedOperation()
    }),
    sendUserOperation: jest.fn<
      ReturnType<SyncNodePermit2ExecutorApi['sendUserOperation']>,
      Parameters<SyncNodePermit2ExecutorApi['sendUserOperation']>
    >(async () => {
      calls.push('sendUserOperation')
      return USER_OP_HASH
    }),
  }
  const wallet = {
    signTypedData: jest.fn<Promise<Hex>, [SyncNodeSignatureTypedData]>(async () => {
      calls.push('signTypedData')
      return PERMIT2_FIXTURE_SIGNATURE
    }),
  }
  const accountChain: SyncNodeDirect4337Chain = { getNonce: jest.fn(), getCode: jest.fn() }
  const saved: SyncNodePermit2Progress[] = []
  const controller = new AbortController()
  const deps: SyncNodePermit2ExecutorDeps = {
    plan,
    progress: { plan, activationSubmitted: false, ...input.progress },
    saveProgress: (progress) => saved.push(progress),
    wallet,
    accountChain,
    assertWallet: jest.fn(),
    signal: controller.signal,
    isUserRejection: (error) => error === REJECTED,
    onStep: jest.fn(),
    nowSeconds: () => PERMIT2_FIXTURE_NOW,
    sleep: async () => undefined,
    api,
  }
  return { plan, api, wallet, deps, saved, calls, controller, accountChain }
}

describe('continueAfterConsent', () => {
  it('should sign once and send no transaction for a PERMIT2 plan', async () => {
    const { api, wallet, deps, plan } = setup()

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
    expect(api.prepareUserOperation).not.toHaveBeenCalled()
    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    expect(api.activate).toHaveBeenCalledWith({ planId: plan.id, owner: plan.owner, signature: PERMIT2_FIXTURE_SIGNATURE })
  })

  it('should fail without signing when the server refuses to prepare the permit', async () => {
    const { api, wallet, deps } = setup()
    api.preparePermit.mockRejectedValue(new SyncNodeApiError('Allowance to Permit2 is 0, below 5000000', 409, 'APPROVAL_REQUIRED'))

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'failed', message: 'Allowance to Permit2 is 0, below 5000000' })
    expect(api.preparePermit).toHaveBeenCalledTimes(1)
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it.each([
    ['spender', { spender: createPermit2Plan().treasury }],
    ['token', { token: createPermit2Plan().treasury }],
    ['amount', { amount: 10n ** 30n }],
    ['plan', { planId: '11111111-2222-4333-8444-555555555555' }],
    ['expiration', { expiration: PERMIT2_FIXTURE_NOW + 365 * 86_400 }],
    ['deadline', { sigDeadline: BigInt(PERMIT2_FIXTURE_NOW + 86_400) }],
  ])('should refuse to sign a PermitSingle whose %s differs from the plan', async (_label, overrides) => {
    const plan = createPermit2Plan()
    const { api, wallet, deps } = setup({ plan, payload: createPermit2Payload(plan, overrides) })

    const result = await continueAfterConsent(deps)

    expect(result.kind).toBe('failed')
    expect(wallet.signTypedData).not.toHaveBeenCalled()
    expect(api.activate).not.toHaveBeenCalled()
  })

  it('should sign exactly the Permit2 domain and PermitSingle the server prepared', async () => {
    const plan = createPermit2Plan()
    const payload = createPermit2Payload(plan)
    const { wallet, deps } = setup({ plan, payload })

    await continueAfterConsent(deps)

    expect(wallet.signTypedData).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: { name: 'Permit2', chainId: plan.chainId, verifyingContract: plan.permit2 },
        primaryType: 'PermitSingle',
        message: {
          details: payload.permit.details,
          spender: plan.spender,
          sigDeadline: payload.permit.sigDeadline,
        },
      }),
    )
  })

  // Wallet checks run before preparing, before the signature prompt and before activating.
  it.each([
    ['preparing', 0],
    ['the signature prompt', 1],
    ['handing over the signature', 2],
  ])('should stop before %s when the account or chain changed', async (_label, checksPassed) => {
    const { api, wallet, deps } = setup()
    let checks = 0
    const assertWallet = (): void => {
      checks += 1
      if (checks > checksPassed) {
        throw new SyncNodeWalletChangedError()
      }
    }

    const result = await continueAfterConsent({ ...deps, assertWallet })

    expect(result.kind).toBe('failed')
    expect(api.preparePermit).toHaveBeenCalledTimes(checksPassed >= 1 ? 1 : 0)
    expect(wallet.signTypedData).toHaveBeenCalledTimes(checksPassed >= 2 ? 1 : 0)
    expect(api.activate).not.toHaveBeenCalled()
  })

  it('should stop without signing once aborted while preparing', async () => {
    const { api, wallet, deps, controller } = setup()
    api.preparePermit.mockImplementationOnce(async () => {
      controller.abort()
      return createPermit2Payload(createPermit2Plan())
    })

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'aborted' })
    expect(wallet.signTypedData).not.toHaveBeenCalled()
  })

  it('should submit nothing and save no hand-over when the signature is rejected', async () => {
    const { api, wallet, deps, saved } = setup()
    wallet.signTypedData.mockRejectedValueOnce(REJECTED)

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'signatureRejected' })
    expect(api.activate).not.toHaveBeenCalled()
    expect(saved).toEqual([])
  })

  it('should mark the hand-over before sending the signature so a refresh never signs again', async () => {
    const { api, deps, saved } = setup()
    api.activate.mockImplementationOnce(async () => {
      expect(saved.at(-1)?.activationSubmitted).toBe(true)
      return { status: 'SUBMITTED', hash: ACTIVATION_HASH }
    })

    const result = await continueAfterConsent(deps)

    expect(result.kind).toBe('confirmed')
  })

  it('should keep confirming, never failing or re-signing, while the activation outcome is unknown', async () => {
    const { api, wallet, deps } = setup()
    api.activate.mockResolvedValueOnce({ status: 'UNKNOWN' })
    api.status.mockResolvedValue({ status: 'SUBMITTED', hash: ACTIVATION_HASH })

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'activationPending', hash: ACTIVATION_HASH })
    expect(api.status).toHaveBeenCalledTimes(SYNCNODE_ACTIVATION_POLL.maxChecks)
    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    expect(api.activate).toHaveBeenCalledTimes(1)
  })

  it('should treat a lost activation response as unknown and confirm only from the status', async () => {
    const { api, deps } = setup()
    api.activate.mockRejectedValueOnce(new SyncNodeApiError('timeout', 0))
    api.status
      .mockResolvedValueOnce({ status: 'QUEUED' })
      .mockResolvedValueOnce({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: 3n })

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: 3n })
  })

  it('should keep polling through a failed status read', async () => {
    const { api, deps } = setup()
    api.activate.mockResolvedValueOnce({ status: 'QUEUED' })
    api.status
      .mockRejectedValueOnce(new SyncNodeApiError('bad gateway', 502))
      .mockResolvedValueOnce({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: 3n })

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: 3n })
    expect(api.status).toHaveBeenCalledTimes(2)
  })

  it('should poll a duplicate activation answered QUEUED instead of failing it', async () => {
    const { api, wallet, deps, plan } = setup()
    api.activate.mockResolvedValueOnce({ status: 'QUEUED' })

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
    expect(api.status).toHaveBeenCalledTimes(1)
    expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
  })

  it('should fail on a definitive refusal of the activation', async () => {
    const { api, deps } = setup()
    api.activate.mockRejectedValueOnce(new SyncNodeApiError('Signature does not match', 401, 'INVALID_SIGNATURE'))

    const result = await continueAfterConsent(deps)

    expect(result).toEqual({ kind: 'failed', message: 'Signature does not match' })
    expect(api.status).not.toHaveBeenCalled()
  })

  it('should only read the status when resuming a plan whose signature was already handed over', async () => {
    const { api, wallet, deps } = setup({ progress: { activationSubmitted: true } })

    const result = await continueAfterConsent(deps)

    expect(result.kind).toBe('confirmed')
    expect(api.status).toHaveBeenCalledTimes(1)
    expect(wallet.signTypedData).not.toHaveBeenCalled()
    expect(api.preparePermit).not.toHaveBeenCalled()
    expect(api.activate).not.toHaveBeenCalled()
  })

  it('should fail a resumed hand-over that never reached the backend once its window closed', async () => {
    const plan = createPermit2Plan({ planExpiresAt: PERMIT2_FIXTURE_NOW - 7_200 })
    const { api, deps } = setup({ plan, progress: { activationSubmitted: true } })
    api.status.mockResolvedValue({ status: 'NOT_STARTED' })

    const result = await continueAfterConsent(deps)

    expect(result.kind).toBe('failed')
    expect(api.activate).not.toHaveBeenCalled()
  })

  describe('ERC2612 plans', () => {
    it("should ask for exactly one signature over the token's EIP-2612 permit and send no transaction", async () => {
      const plan = createErc2612Plan()
      const payload = createErc2612Payload(plan)
      const { api, wallet, deps } = setup({ plan, payload })

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
      expect(api.prepareUserOperation).not.toHaveBeenCalled()
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
      expect(wallet.signTypedData).toHaveBeenCalledWith({
        domain: { name: 'USDC', version: '2', chainId: plan.chainId, verifyingContract: plan.token },
        types: {
          Permit: [
            { name: 'owner', type: 'address' },
            { name: 'spender', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'nonce', type: 'uint256' },
            { name: 'deadline', type: 'uint256' },
          ],
        },
        primaryType: 'Permit',
        message: {
          owner: plan.owner,
          spender: plan.spender,
          value: plan.amount,
          nonce: 0n,
          deadline: payload.erc2612.deadline,
        },
      })
      expect(api.activate).toHaveBeenCalledWith({ planId: plan.id, owner: plan.owner, signature: PERMIT2_FIXTURE_SIGNATURE })
    })

    it.each<[string, Parameters<typeof createErc2612Payload>[1]]>([
      ['owner', { owner: createPermit2Plan().treasury }],
      ['spender', { spender: createPermit2Plan().treasury }],
      ['amount', { value: 10n ** 30n }],
      ['plan', { planId: '11111111-2222-4333-8444-555555555555' }],
      ['deadline', { deadline: BigInt(PERMIT2_FIXTURE_NOW + 86_400) }],
      [
        'token',
        { domain: { name: 'USDC', version: '2', chainId: createPermit2Plan().chainId, verifyingContract: createPermit2Plan().treasury } },
      ],
      ['chain', { domain: { name: 'USDC', version: '2', chainId: 1, verifyingContract: createPermit2Plan().token } }],
    ])('should refuse to sign a permit whose %s differs from the plan', async (_label, overrides) => {
      const plan = createErc2612Plan()
      const { api, wallet, deps } = setup({ plan, payload: createErc2612Payload(plan, overrides) })

      const result = await continueAfterConsent(deps)

      expect(result.kind).toBe('failed')
      expect(wallet.signTypedData).not.toHaveBeenCalled()
      expect(api.activate).not.toHaveBeenCalled()
    })

    it('should refuse a signature request of another method than the disclosed plan', async () => {
      const erc2612Plan = createErc2612Plan()
      const permit2Plan = createPermit2Plan()
      const mismatched = [
        setup({ plan: erc2612Plan, payload: createPermit2Payload(erc2612Plan) }),
        setup({ plan: permit2Plan, payload: createErc2612Payload(permit2Plan) }),
      ]

      for (const { wallet, deps } of mismatched) {
        expect((await continueAfterConsent(deps)).kind).toBe('failed')
        expect(wallet.signTypedData).not.toHaveBeenCalled()
      }
    })

    it('should submit nothing when the permit signature is rejected', async () => {
      const plan = createErc2612Plan()
      const { api, wallet, deps } = setup({ plan, payload: createErc2612Payload(plan) })
      wallet.signTypedData.mockRejectedValueOnce(REJECTED)

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'signatureRejected' })
      expect(api.activate).not.toHaveBeenCalled()
    })
  })

  describe('ACCOUNT_BATCH plans (Direct4337)', () => {
    it('should sponsor, sign once as controller, hand the operation to the bundler and confirm from the server', async () => {
      const plan = createAccountBatchPlan()
      const { api, wallet, deps, calls, accountChain } = setup({ plan })

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: plan.amount })
      expect(api.prepareUserOperation).toHaveBeenCalledWith({
        planId: plan.id,
        chainId: plan.chainId,
        batch: plan.accountBatch,
        chain: accountChain,
      })
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
      expect(wallet.signTypedData).toHaveBeenCalledWith(preparedOperation().typedData)
      expect(api.sendUserOperation).toHaveBeenCalledWith({ prepared: preparedOperation(), signature: PERMIT2_FIXTURE_SIGNATURE })
      expect(api.preparePermit).not.toHaveBeenCalled()
      expect(api.activate).not.toHaveBeenCalled()
      expect(calls).toEqual(['prepareUserOperation', 'signTypedData', 'sendUserOperation', 'status'])
    })

    it('should report each Direct4337 step in order', async () => {
      const { deps } = setup({ plan: createAccountBatchPlan() })

      await continueAfterConsent(deps)

      expect(jest.mocked(deps.onStep).mock.calls.map(([step]) => step.kind)).toEqual([
        'sponsoringBatch',
        'signingBatch',
        'submittingBatch',
      ])
    })

    it('should save the UserOperation hash as handed over before it reaches the bundler', async () => {
      const { api, deps, saved } = setup({ plan: createAccountBatchPlan() })
      api.sendUserOperation.mockImplementationOnce(async () => {
        expect(saved.at(-1)).toEqual(expect.objectContaining({ userOpHash: USER_OP_HASH, activationSubmitted: true }))
        return USER_OP_HASH
      })

      expect((await continueAfterConsent(deps)).kind).toBe('confirmed')
    })

    it('should fail without a wallet prompt when sponsorship is refused', async () => {
      const { api, wallet, deps, saved } = setup({ plan: createAccountBatchPlan() })
      api.prepareUserOperation.mockRejectedValueOnce(new SyncNodeRpcError('The sponsor budget is used up', 'BUDGET_EXCEEDED:global'))

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'failed', message: 'The sponsor budget is used up' })
      expect(wallet.signTypedData).not.toHaveBeenCalled()
      expect(api.sendUserOperation).not.toHaveBeenCalled()
      expect(saved).toEqual([])
    })

    it('should send and save nothing when the controller declines to sign', async () => {
      const { api, wallet, deps, saved } = setup({ plan: createAccountBatchPlan() })
      wallet.signTypedData.mockRejectedValueOnce(REJECTED)

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'batchRejected' })
      expect(api.sendUserOperation).not.toHaveBeenCalled()
      expect(api.status).not.toHaveBeenCalled()
      expect(saved).toEqual([])
    })

    it('should fail on a definitive bundler refusal without polling', async () => {
      const { api, deps } = setup({ plan: createAccountBatchPlan() })
      api.sendUserOperation.mockRejectedValueOnce(new SyncNodeRpcError('AA23 reverted'))

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'failed', message: 'AA23 reverted' })
      expect(api.status).not.toHaveBeenCalled()
    })

    it('should report outdated fees, not a failure, when the bundler refuses the price after the signature', async () => {
      const { api, wallet, deps } = setup({ plan: createAccountBatchPlan() })
      api.sendUserOperation.mockRejectedValueOnce(
        new SyncNodeRpcError('maxFeePerGas must be at least 647453137 (current maxFeePerGas: 214396899)', 'FEE_TOO_LOW'),
      )

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'batchFeeOutdated' })
      expect(api.sendUserOperation).toHaveBeenCalledTimes(1)
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
      expect(api.status).not.toHaveBeenCalled()
    })

    it.each<[string, Error]>([
      ['a lost connection', new SyncNodeApiError('timeout', 0)],
      ['a server error', new SyncNodeApiError('bad gateway', 502)],
      ['an unreadable bundler answer', new SyncNodeRpcError('The bundler accepted another UserOperation hash', SYNCNODE_RPC_MALFORMED)],
    ])('should settle from the server, never resending, after %s', async (_label, error) => {
      const { api, wallet, deps } = setup({ plan: createAccountBatchPlan() })
      api.sendUserOperation.mockRejectedValueOnce(error)

      const result = await continueAfterConsent(deps)

      expect(result.kind).toBe('confirmed')
      expect(api.status).toHaveBeenCalledTimes(1)
      expect(api.sendUserOperation).toHaveBeenCalledTimes(1)
      expect(wallet.signTypedData).toHaveBeenCalledTimes(1)
    })

    it.each<[string, Partial<ReturnType<typeof createAccountBatch>>]>([
      ['has expired', { expiresAt: PERMIT2_FIXTURE_NOW }],
      ['is controlled by another address', { controller: createPermit2Plan().treasury }],
    ])('should refuse a sponsored plan that %s', async (_label, overrides) => {
      const plan = createAccountBatchPlan()
      const { api, wallet, deps } = setup({ plan: { ...plan, accountBatch: createAccountBatch(overrides) } })

      expect((await continueAfterConsent(deps)).kind).toBe('failed')
      expect(api.prepareUserOperation).not.toHaveBeenCalled()
      expect(wallet.signTypedData).not.toHaveBeenCalled()
    })

    it('should accept the reset-first batch when a smaller allowance is left', async () => {
      const plan = createAccountBatchPlan({
        allowance: 1n,
        calls: [erc20ApproveCall(0n), erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()],
      })
      const { deps } = setup({ plan })

      expect((await continueAfterConsent(deps)).kind).toBe('confirmed')
    })

    it('should accept the reset-first batch when a larger allowance is left (exact allowance)', async () => {
      const plan = createAccountBatchPlan({
        allowance: 10n ** 30n,
        calls: [erc20ApproveCall(0n), erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()],
      })
      const { deps } = setup({ plan })

      expect((await continueAfterConsent(deps)).kind).toBe('confirmed')
    })

    it('should accept a batch without ERC-20 calls when the allowance already is the amount', async () => {
      const plan = createAccountBatchPlan({ allowance: 5_000_000n, calls: [permit2ApproveCall(), activateCall()] })
      const { deps } = setup({ plan })

      expect((await continueAfterConsent(deps)).kind).toBe('confirmed')
    })

    it.each<[string, Partial<SyncNodePermit2Plan>, SyncNodeAccountCall[]]>([
      ['a MAX approve to Permit2', {}, [erc20ApproveCall(2n ** 256n - 1n), permit2ApproveCall(), activateCall()]],
      [
        'an approve to another spender',
        {},
        [erc20ApproveCall(5_000_000n, { spender: createPermit2Plan().treasury }), permit2ApproveCall(), activateCall()],
      ],
      ['a larger Permit2 amount', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall({ amount: 10n ** 30n }), activateCall()]],
      ['another Permit2 spender', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall({ spender: createPermit2Plan().treasury }), activateCall()]],
      ['another Permit2 expiration', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall({ expiration: PERMIT2_FIXTURE_NOW + 60 }), activateCall()]],
      ['the activation sent elsewhere', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall(createPermit2Plan().treasury)]],
      ['a missing activation', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall()]],
      ['an extra call', {}, [erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall(), activateCall()]],
      ['an unannounced reset', {}, [erc20ApproveCall(0n), erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()]],
      ['no reset over a larger allowance', { allowance: 10n ** 30n }, [erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()]],
      ['an approve when the allowance already is the amount', { allowance: 5_000_000n }, [erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()]],
      ['a mislabelled call', {}, [erc20ApproveCall(5_000_000n), { ...permit2ApproveCall(), kind: 'ACTIVATE' }, activateCall()]],
      [
        'a reset labelled as the approve',
        { allowance: 1n },
        [{ ...erc20ApproveCall(0n), kind: 'ERC20_APPROVE_PERMIT2' }, erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()],
      ],
    ])('should refuse to sponsor a batch with %s', async (_label, planOverrides, batchCalls) => {
      const { api, wallet, deps } = setup({ plan: createAccountBatchPlan({ ...planOverrides, calls: batchCalls }) })

      const result = await continueAfterConsent(deps)

      expect(result.kind).toBe('failed')
      expect(api.prepareUserOperation).not.toHaveBeenCalled()
      expect(wallet.signTypedData).not.toHaveBeenCalled()
    })

    it.each([
      ['already passed', PERMIT2_FIXTURE_NOW],
      ['beyond the disclosed validity', PERMIT2_FIXTURE_NOW + 365 * 86_400],
    ])('should refuse a batch whose Permit2 expiration is %s', async (_label, permit2Expiration) => {
      const calls = [erc20ApproveCall(5_000_000n), permit2ApproveCall({ expiration: permit2Expiration }), activateCall()]
      const plan = createAccountBatchPlan({ calls })
      const { api, deps } = setup({ plan: { ...plan, accountBatch: createAccountBatch({ calls, expiration: permit2Expiration }) } })

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'failed', message: 'account batch Permit2 expiration is outside the disclosed validity' })
      expect(api.prepareUserOperation).not.toHaveBeenCalled()
    })

    // Wallet checks run before sponsoring, before the signature prompt and before the hand-over.
    it.each([
      ['sponsoring', 0],
      ['the signature prompt', 1],
      ['handing over the operation', 2],
    ])('should stop before %s when the account or chain changed', async (_label, checksPassed) => {
      const { api, wallet, deps, saved } = setup({ plan: createAccountBatchPlan() })
      let checks = 0
      const assertWallet = (): void => {
        checks += 1
        if (checks > checksPassed) {
          throw new SyncNodeWalletChangedError()
        }
      }

      const result = await continueAfterConsent({ ...deps, assertWallet })

      expect(result.kind).toBe('failed')
      expect(api.prepareUserOperation).toHaveBeenCalledTimes(checksPassed >= 1 ? 1 : 0)
      expect(wallet.signTypedData).toHaveBeenCalledTimes(checksPassed >= 2 ? 1 : 0)
      expect(api.sendUserOperation).not.toHaveBeenCalled()
      expect(saved).toEqual([])
    })

    it('should not count the operation as authorized until the server sees the activation on chain', async () => {
      const { api, deps } = setup({ plan: createAccountBatchPlan() })
      api.status
        .mockResolvedValueOnce({ status: 'NOT_STARTED' })
        .mockResolvedValueOnce({ status: 'SUBMITTED', hash: ACTIVATION_HASH })
        .mockResolvedValueOnce({ status: 'CONFIRMED', hash: ACTIVATION_HASH, grantedAmount: 7n })

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'confirmed', hash: ACTIVATION_HASH, grantedAmount: 7n })
      expect(api.status).toHaveBeenCalledTimes(3)
    })

    it('should resume a handed-over operation from the server status alone, never sponsoring or signing again', async () => {
      const { api, wallet, deps } = setup({
        plan: createAccountBatchPlan(),
        progress: { userOpHash: USER_OP_HASH, activationSubmitted: true },
      })

      const result = await continueAfterConsent(deps)

      expect(result.kind).toBe('confirmed')
      expect(api.status).toHaveBeenCalledTimes(1)
      expect(api.prepareUserOperation).not.toHaveBeenCalled()
      expect(wallet.signTypedData).not.toHaveBeenCalled()
      expect(api.sendUserOperation).not.toHaveBeenCalled()
    })

    it('should fail an operation the chain never activated once the plan window closed', async () => {
      const plan = createAccountBatchPlan({ planExpiresAt: PERMIT2_FIXTURE_NOW - 7_200 })
      const { api, deps } = setup({ plan, progress: { userOpHash: USER_OP_HASH, activationSubmitted: true } })
      api.status.mockResolvedValue({ status: 'NOT_STARTED' })

      const result = await continueAfterConsent(deps)

      expect(result).toEqual({ kind: 'failed', message: 'No activation from the authorization batch was found on chain' })
    })
  })
})
