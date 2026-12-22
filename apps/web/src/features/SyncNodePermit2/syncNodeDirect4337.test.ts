import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountExecuteBatch,
  syncNodeUserOperationHash,
} from 'features/SyncNodePermit2/controlled4337Account'
import {
  prepareSponsoredUserOperation,
  sendSignedUserOperation,
  type SyncNodeDirect4337Chain,
  type SyncNodeDirect4337Rpc,
} from 'features/SyncNodePermit2/syncNodeDirect4337'
import {
  createAccountBatch,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_PAYMASTER,
  PERMIT2_FIXTURE_PLAN_HASH,
  PERMIT2_FIXTURE_PLAN_ID,
  PERMIT2_FIXTURE_PLAN_TOKEN,
  PERMIT2_FIXTURE_POLICY_ID,
  PERMIT2_FIXTURE_SIGNATURE,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import { SYNCNODE_RPC_MALFORMED, SyncNodeRpcError } from 'features/SyncNodePermit2/syncNodePermit2Api'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { getAddress, type Hex } from 'viem'

const CHAIN_ID = UniverseChainId.Sepolia
const STUB_DATA: Hex = `0x${'00'.repeat(64)}${'01'.repeat(65)}`
const FINAL_DATA: Hex = `0x${'00'.repeat(64)}${'2a'.repeat(65)}`
const CONTEXT = {
  planId: PERMIT2_FIXTURE_PLAN_ID,
  planToken: PERMIT2_FIXTURE_PLAN_TOKEN,
  policyId: PERMIT2_FIXTURE_POLICY_ID,
  planHash: PERMIT2_FIXTURE_PLAN_HASH,
}
const OTHER_PAYMASTER = getAddress('0x3c44cdddb6a900fa2b585dd299e03d12fa4293bc')

type RpcAnswers = Partial<Record<string, unknown>>

function setup(input: { code?: Hex; nonce?: bigint; paymaster?: RpcAnswers; bundler?: RpcAnswers } = {}) {
  const paymasterAnswers: RpcAnswers = {
    pm_getPaymasterStubData: {
      paymaster: PERMIT2_FIXTURE_PAYMASTER,
      paymasterData: STUB_DATA,
      paymasterVerificationGasLimit: '0xea60',
      paymasterPostOpGasLimit: '0x0',
      isFinal: false,
    },
    pm_getPaymasterData: {
      paymaster: PERMIT2_FIXTURE_PAYMASTER,
      paymasterData: FINAL_DATA,
      paymasterVerificationGasLimit: '0xea60',
      paymasterPostOpGasLimit: '0x0',
    },
    ...input.paymaster,
  }
  const bundlerAnswers: RpcAnswers = {
    pimlico_getUserOperationGasPrice: {
      slow: { maxFeePerGas: '0x1', maxPriorityFeePerGas: '0x1' },
      fast: { maxFeePerGas: '0x77359400', maxPriorityFeePerGas: '0x3b9aca00' },
    },
    eth_estimateUserOperationGas: { callGasLimit: '0x7a120', verificationGasLimit: '0xf4240', preVerificationGas: '0xea60' },
    ...input.bundler,
  }
  const answer = (answers: RpcAnswers) => async (method: string): Promise<unknown> => {
    const result = answers[method]
    if (result instanceof Error) {
      throw result
    }
    return result
  }
  const rpc = {
    paymaster: jest.fn<Promise<unknown>, [string, unknown[]]>(answer(paymasterAnswers)),
    bundler: jest.fn<Promise<unknown>, [string, unknown[]]>(answer(bundlerAnswers)),
  } satisfies SyncNodeDirect4337Rpc
  const chain = {
    getNonce: jest.fn<Promise<bigint>, [`0x${string}`]>().mockResolvedValue(input.nonce ?? 0n),
    getCode: jest.fn<Promise<Hex | undefined>, [`0x${string}`]>().mockResolvedValue(input.code),
  } satisfies SyncNodeDirect4337Chain
  const batch = createAccountBatch()
  const prepare = () => prepareSponsoredUserOperation({ planId: PERMIT2_FIXTURE_PLAN_ID, chainId: CHAIN_ID, batch, chain, rpc })
  const calls = (mock: typeof rpc.paymaster, method: string): unknown[][] =>
    mock.mock.calls.filter(([m]) => m === method).map(([, params]) => params)
  return { rpc, chain, batch, prepare, calls }
}

describe('prepareSponsoredUserOperation', () => {
  it('should deploy the undeployed account and sponsor exactly the plan calls in two paymaster stages', async () => {
    const { rpc, chain, batch, prepare, calls } = setup()

    const prepared = await prepare()

    expect(chain.getNonce).toHaveBeenCalledWith(PERMIT2_FIXTURE_EXECUTION_ACCOUNT)
    const callData = controlledAccountExecuteBatch(batch.calls)
    const [stubParams] = calls(rpc.paymaster, 'pm_getPaymasterStubData')
    expect(stubParams).toEqual([
      {
        sender: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
        nonce: '0x0',
        factory: batch.accountFactory,
        factoryData: batch.accountFactoryData,
        callData,
        // 1.5 × the fast quote (2 gwei / 1 gwei): the price may rise while the controller signs.
        maxFeePerGas: '0xb2d05e00',
        maxPriorityFeePerGas: '0x59682f00',
        signature: '0x',
      },
      SYNCNODE_ENTRY_POINT_V07,
      '0xaa36a7',
      CONTEXT,
    ])
    const [estimateParams] = calls(rpc.bundler, 'eth_estimateUserOperationGas')
    expect(estimateParams).toEqual([
      expect.objectContaining({
        paymaster: PERMIT2_FIXTURE_PAYMASTER,
        paymasterData: STUB_DATA,
        paymasterVerificationGasLimit: '0xea60',
        paymasterPostOpGasLimit: '0x0',
        signature: expect.stringMatching(/^0x[0-9a-f]{130}$/),
      }),
      SYNCNODE_ENTRY_POINT_V07,
    ])
    const [finalParams] = calls(rpc.paymaster, 'pm_getPaymasterData')
    expect(finalParams).toEqual([
      expect.objectContaining({
        callGasLimit: '0x7a120',
        verificationGasLimit: '0xf4240',
        preVerificationGas: '0xea60',
        paymasterVerificationGasLimit: '0xea60',
        paymasterPostOpGasLimit: '0x0',
      }),
      SYNCNODE_ENTRY_POINT_V07,
      '0xaa36a7',
      CONTEXT,
    ])

    expect(prepared.userOperation).toEqual(
      expect.objectContaining({ factory: batch.accountFactory, paymasterData: FINAL_DATA, callData, signature: '0x' }),
    )
    expect(prepared.userOpHash).toBe(syncNodeUserOperationHash(prepared.userOperation, CHAIN_ID))
    expect(prepared.typedData.domain).toEqual({
      name: 'Controlled4337Account',
      version: '1',
      chainId: CHAIN_ID,
      verifyingContract: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    })
    expect(prepared.typedData.message).toEqual({ userOpHash: prepared.userOpHash })
  })

  it('should send no deployment once the account has code, at its current EntryPoint nonce', async () => {
    const { rpc, prepare, calls } = setup({ code: '0x363d3d37', nonce: 4n })

    const prepared = await prepare()

    expect(prepared.userOperation.factory).toBeUndefined()
    expect(prepared.userOperation.nonce).toBe(4n)
    for (const [op] of [...calls(rpc.paymaster, 'pm_getPaymasterStubData'), ...calls(rpc.paymaster, 'pm_getPaymasterData')]) {
      expect(op).not.toHaveProperty('factory')
      expect(op).toEqual(expect.objectContaining({ nonce: '0x4' }))
    }
  })

  it('should stop before estimation when the stub names another paymaster than the account accepts', async () => {
    const { rpc, prepare, calls } = setup({
      paymaster: {
        pm_getPaymasterStubData: {
          paymaster: OTHER_PAYMASTER,
          paymasterData: STUB_DATA,
          paymasterVerificationGasLimit: '0xea60',
          paymasterPostOpGasLimit: '0x0',
          isFinal: false,
        },
      },
    })

    await expect(prepare()).rejects.toMatchObject({ reason: 'PAYMASTER_MISMATCH' })
    expect(calls(rpc.bundler, 'eth_estimateUserOperationGas')).toHaveLength(0)
    expect(calls(rpc.paymaster, 'pm_getPaymasterData')).toHaveLength(0)
  })

  it('should never reserve the plan when the stub claims to be final', async () => {
    const { rpc, prepare, calls } = setup({
      paymaster: {
        pm_getPaymasterStubData: {
          paymaster: PERMIT2_FIXTURE_PAYMASTER,
          paymasterData: STUB_DATA,
          paymasterVerificationGasLimit: '0xea60',
          paymasterPostOpGasLimit: '0x0',
          isFinal: true,
        },
      },
    })

    await expect(prepare()).rejects.toMatchObject({ reason: 'PAYMASTER_STUB_FINAL' })
    expect(calls(rpc.paymaster, 'pm_getPaymasterData')).toHaveLength(0)
  })

  it('should refuse final paymaster data for other gas limits than the stub', async () => {
    const { prepare } = setup({
      paymaster: {
        pm_getPaymasterData: {
          paymaster: PERMIT2_FIXTURE_PAYMASTER,
          paymasterData: FINAL_DATA,
          paymasterVerificationGasLimit: '0x186a0',
          paymasterPostOpGasLimit: '0x0',
        },
      },
    })

    await expect(prepare()).rejects.toMatchObject({ reason: 'PAYMASTER_GAS_MISMATCH' })
  })

  it("should pass the gate's refusal through without estimating", async () => {
    const { rpc, prepare, calls } = setup({
      paymaster: { pm_getPaymasterStubData: new SyncNodeRpcError('budget used up', 'BUDGET_EXCEEDED:global') },
    })

    await expect(prepare()).rejects.toMatchObject({ reason: 'BUDGET_EXCEEDED:global' })
    expect(calls(rpc.bundler, 'eth_estimateUserOperationGas')).toHaveLength(0)
  })

  it.each<[string, RpcAnswers]>([
    ['a gas price without a fast tier', { pimlico_getUserOperationGasPrice: { slow: { maxFeePerGas: '0x1', maxPriorityFeePerGas: '0x1' } } }],
    [
      'a priority fee above the max fee',
      { pimlico_getUserOperationGasPrice: { fast: { maxFeePerGas: '0x1', maxPriorityFeePerGas: '0x2' } } },
    ],
    ['an estimate with a decimal limit', { eth_estimateUserOperationGas: { callGasLimit: '500000', verificationGasLimit: '0x1', preVerificationGas: '0x1' } }],
  ])('should refuse %s as unreadable', async (_label, bundler) => {
    const { prepare } = setup({ bundler })

    await expect(prepare()).rejects.toMatchObject({ reason: SYNCNODE_RPC_MALFORMED })
  })
})

describe('sendSignedUserOperation', () => {
  it('should send the controller-signed operation and return the hash it signed', async () => {
    const { rpc, prepare, calls } = setup()
    const prepared = await prepare()
    rpc.bundler.mockResolvedValueOnce(prepared.userOpHash)

    await expect(sendSignedUserOperation({ prepared, signature: PERMIT2_FIXTURE_SIGNATURE, rpc })).resolves.toBe(prepared.userOpHash)
    expect(calls(rpc.bundler, 'eth_sendUserOperation')).toEqual([
      [expect.objectContaining({ paymasterData: FINAL_DATA, signature: PERMIT2_FIXTURE_SIGNATURE }), SYNCNODE_ENTRY_POINT_V07],
    ])
  })

  it('should treat another hash from the bundler as unreadable, not as a refusal', async () => {
    const { rpc, prepare } = setup()
    const prepared = await prepare()
    rpc.bundler.mockResolvedValueOnce(`0x${'cd'.repeat(32)}`)

    await expect(sendSignedUserOperation({ prepared, signature: PERMIT2_FIXTURE_SIGNATURE, rpc })).rejects.toMatchObject({
      reason: SYNCNODE_RPC_MALFORMED,
    })
  })
})
