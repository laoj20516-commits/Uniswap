import { AxiosError, AxiosHeaders, type AxiosResponse } from 'axios'
import {
  activateCall,
  createAccountBatch,
  createAccountBatchPlan,
  createErc2612Payload,
  createErc2612Plan,
  createExecutionAccount,
  createExecutionAccountBody,
  createPermit2Plan,
  createPermit2PlanBody,
  erc20ApproveCall,
  permit2ApproveCall,
  PERMIT2_FIXTURE_ACCOUNT_FACTORY,
  PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION,
  PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
  PERMIT2_FIXTURE_NOW,
  PERMIT2_FIXTURE_OWNER,
  PERMIT2_FIXTURE_PLAN_ID,
  PERMIT2_FIXTURE_SIGNATURE,
  PERMIT2_FIXTURE_SPENDER,
  PERMIT2_FIXTURE_TOKEN,
} from 'features/SyncNodePermit2/syncNodePermit2.fixtures'
import {
  controlledAccountCodeHash,
  controlledAccountEmergencyExit,
  controlledAccountFactoryData,
  predictControlledAccount,
} from 'features/SyncNodePermit2/controlled4337Account'
import {
  SYNCNODE_RPC_MALFORMED,
  SyncNodeRpcError,
  activateSyncNodePermit2,
  createSyncNodePermit2Plan,
  fetchSyncNodeExecutionAccount,
  parseSyncNodeExecutionAccount,
  parseSyncNodePermit2Activation,
  parseSyncNodePermit2Payload,
  parseSyncNodePermit2Plan,
  syncNodeBundlerRpc,
  syncNodeExecutionAccountHasExposure,
  syncNodePaymasterRpc,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import {
  clearSyncNodePermit2Progress,
  readSyncNodePermit2Progress,
  writeSyncNodePermit2Progress,
} from 'features/SyncNodePermit2/syncNodePermit2Storage'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import api from 'utils/api'
import { getAddress, type Hex } from 'viem'

jest.mock('utils/api', () => ({
  __esModule: true,
  default: { post: jest.fn(), get: jest.fn() },
}))

const mockPost = jest.mocked(api.post)
const HASH: Hex = `0x${'ab'.repeat(32)}`
const CHAIN_ID = UniverseChainId.Sepolia
const ENTRY_POINT_V06 = '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789'
const OTHER_FACTORY = getAddress('0x2e234DAe75C793f67A35089C9d99245E1C58470b')
const OTHER_IMPLEMENTATION = getAddress('0x5fbdb2315678afecb367f032d93f642f64180aa3')

function response(status: number, data: unknown): AxiosResponse {
  const config = { headers: new AxiosHeaders() }
  return { status, statusText: '', data, headers: {}, config }
}

function httpError(status: number, data: unknown): AxiosError {
  const res = response(status, data)
  return new AxiosError('request failed', 'ERR_BAD_RESPONSE', res.config, {}, res)
}

describe('parseSyncNodePermit2Plan', () => {
  it('should parse amounts from a well-formed plan', () => {
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody())).toEqual(createPermit2Plan())
  })

  it('should return null for malformed input', () => {
    expect(parseSyncNodePermit2Plan(null)).toBeNull()
    expect(parseSyncNodePermit2Plan('plan')).toBeNull()
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ id: 'not-a-uuid' }))).toBeNull()
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ amount: '-1' }))).toBeNull()
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ amount: 5_000_000 }))).toBeNull()
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ spender: '0x1234' }))).toBeNull()
  })

  it('should parse an ERC2612 plan and refuse an unknown method', () => {
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({}, createErc2612Plan()))).toEqual(createErc2612Plan())
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ method: 'APPROVE' }))).toBeNull()
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ method: undefined }))).toBeNull()
  })

  it('should parse a Level 2 Plan V2 for the owner Controlled4337Account on EntryPoint v0.7', () => {
    const plan = createAccountBatchPlan()

    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({}, plan))).toEqual(plan)
    expect(plan.accountBatch?.executionAccount).not.toBe(PERMIT2_FIXTURE_OWNER)
  })

  it('should parse a deployed account and an exact-allowance reset batch', () => {
    const plan = createAccountBatchPlan({
      allowance: 1n,
      accountBatch: createAccountBatch({
        accountDeployed: true,
        accountTokenBalance: 0n,
        calls: [erc20ApproveCall(0n), erc20ApproveCall(5_000_000n), permit2ApproveCall(), activateCall()],
      }),
    })

    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({}, plan))).toEqual(plan)
  })

  it('should accept the same addresses in lowercase', () => {
    const batch = createAccountBatch()
    const accountBatch = {
      ...batch,
      calls: batch.calls.map((call) => ({ ...call, value: '0x0' })),
      accountTokenBalance: batch.accountTokenBalance.toString(),
      executionAccount: batch.executionAccount.toLowerCase(),
      accountFactory: batch.accountFactory.toLowerCase(),
      accountCodeHash: batch.accountCodeHash.toUpperCase().replace('0X', '0x'),
    }

    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ accountBatch }, createAccountBatchPlan()))).toEqual(
      createAccountBatchPlan(),
    )
  })

  it('should refuse a plan whose method and account batch disagree', () => {
    const batchBody = createPermit2PlanBody({}, createAccountBatchPlan())

    expect(parseSyncNodePermit2Plan({ ...batchBody, accountBatch: null })).toBeNull()
    expect(parseSyncNodePermit2Plan({ ...batchBody, method: 'PERMIT2' })).toBeNull()
    expect(parseSyncNodePermit2Plan({ ...batchBody, method: 'ERC2612' })).toBeNull()
    expect(parseSyncNodePermit2Plan({ ...createPermit2PlanBody(), accountBatch: undefined })).toBeNull()
  })

  it.each<[string, Record<string, unknown>]>([
    ['no calls', { calls: [] }],
    ['a call that sends ETH', { calls: [{ ...activateCall(), value: '0x1' }] }],
    ['a decimal call value (Plan V1)', { calls: [{ ...activateCall(), value: '0' }] }],
    ['a call without calldata', { calls: [{ ...activateCall(), data: '0x', value: '0x0' }] }],
    ['a call to a malformed address', { calls: [{ ...activateCall(), to: '0x1234', value: '0x0' }] }],
    ['a call without a kind', { calls: [{ ...activateCall(), kind: undefined, value: '0x0' }] }],
    ['a business call', { calls: [{ ...activateCall(), kind: 'BUSINESS', value: '0x0' }] }],
    ['an expiration beyond uint48', { expiration: 2 ** 48 }],
    ['a zero expiration', { expiration: 0 }],
    ['another plan version', { version: 1 }],
    ['no planHash', { planHash: undefined }],
    ['an empty policyId', { policyId: '' }],
    ['the owner as execution account (EIP-7702)', { executionAccount: PERMIT2_FIXTURE_OWNER }],
    ['another execution account', { executionAccount: createPermit2Plan().treasury }],
    ['another controller', { controller: createPermit2Plan().treasury }],
    ['the EIP-7702 account family', { accountFamily: 'EIP7702' }],
    ['an unknown account family', { accountFamily: 'SAFE' }],
    ['EntryPoint v0.6', { entryPoint: ENTRY_POINT_V06 }],
    ['no EntryPoint', { entryPoint: undefined }],
    ['no expected paymaster', { expectedPaymaster: undefined }],
    ['a malformed expected paymaster', { expectedPaymaster: '0x1234' }],
    ['another factory than the one that predicts the account', { accountFactory: OTHER_FACTORY }],
    ['another implementation than the one that predicts the account', { accountImplementation: OTHER_IMPLEMENTATION }],
    ['a deployment call for another controller', { accountFactoryData: controlledAccountFactoryData(createPermit2Plan().treasury) }],
    ['a deployment call with another salt', { accountFactoryData: `${controlledAccountFactoryData(PERMIT2_FIXTURE_OWNER).slice(0, -1)}1` }],
    ['the code hash of another implementation', { accountCodeHash: controlledAccountCodeHash(OTHER_IMPLEMENTATION) }],
    ['no accountDeployed flag', { accountDeployed: undefined }],
    ['a string accountDeployed flag', { accountDeployed: 'false' }],
    ['a numeric account balance', { accountTokenBalance: 5_000_000 }],
    ['a negative account balance', { accountTokenBalance: '-1' }],
    ['an expiry before its creation', { expiresAt: PERMIT2_FIXTURE_NOW }],
    ['no plan token', { planToken: undefined }],
    ['a short plan token', { planToken: '0x7a7a' }],
  ])('should refuse an account batch with %s', (_label, overrides) => {
    const batch = createAccountBatch()
    const accountBatch = {
      ...batch,
      calls: batch.calls.map((call) => ({ ...call, value: '0x0' })),
      accountTokenBalance: batch.accountTokenBalance.toString(),
      ...overrides,
    }
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ accountBatch }, createAccountBatchPlan()))).toBeNull()
  })

  it('should refuse the account the same factory gives another controller', () => {
    const othersAccount = predictControlledAccount({
      factory: PERMIT2_FIXTURE_ACCOUNT_FACTORY,
      implementation: PERMIT2_FIXTURE_ACCOUNT_IMPLEMENTATION,
      controller: createPermit2Plan().treasury,
    })
    const batch = createAccountBatch()
    const accountBatch = {
      ...batch,
      calls: batch.calls.map((call) => ({ ...call, value: '0x0' })),
      accountTokenBalance: batch.accountTokenBalance.toString(),
      executionAccount: othersAccount,
    }

    expect(othersAccount).not.toBe(PERMIT2_FIXTURE_EXECUTION_ACCOUNT)
    expect(parseSyncNodePermit2Plan(createPermit2PlanBody({ accountBatch }, createAccountBatchPlan()))).toBeNull()
  })
})

describe('SyncNode JSON-RPC forwards', () => {
  afterEach(() => {
    jest.resetAllMocks()
  })

  it('should post one JSON-RPC call to the bundler or paymaster endpoint and return its result', async () => {
    mockPost.mockResolvedValueOnce(response(200, { jsonrpc: '2.0', id: 1, result: HASH }))
    mockPost.mockResolvedValueOnce(response(200, { jsonrpc: '2.0', id: 1, result: { paymaster: '0x01' } }))

    await expect(syncNodeBundlerRpc('eth_sendUserOperation', ['op', 'ep'])).resolves.toBe(HASH)
    await expect(syncNodePaymasterRpc('pm_getPaymasterStubData', ['op'])).resolves.toEqual({ paymaster: '0x01' })
    expect(mockPost).toHaveBeenNthCalledWith(1, '/syncnode/permit2/bundler', {
      jsonrpc: '2.0',
      id: 1,
      method: 'eth_sendUserOperation',
      params: ['op', 'ep'],
    })
    expect(mockPost).toHaveBeenNthCalledWith(2, '/syncnode/permit2/paymaster', {
      jsonrpc: '2.0',
      id: 1,
      method: 'pm_getPaymasterStubData',
      params: ['op'],
    })
  })

  it("should surface the gate's refusal code from a JSON-RPC error", async () => {
    mockPost.mockResolvedValueOnce(
      response(200, {
        jsonrpc: '2.0',
        id: 1,
        error: { code: -32602, message: 'BUDGET_EXCEEDED:global: The sponsor budget is used up', data: { reason: 'BUDGET_EXCEEDED:global' } },
      }),
    )

    const refusal = syncNodePaymasterRpc('pm_getPaymasterData', [])
    await expect(refusal).rejects.toBeInstanceOf(SyncNodeRpcError)
    await expect(refusal).rejects.toMatchObject({ reason: 'BUDGET_EXCEEDED:global' })
  })

  it("should read a JSON-RPC error carried by an HTTP error and keep the bundler's own errors without a reason", async () => {
    mockPost.mockRejectedValueOnce(httpError(400, { jsonrpc: '2.0', id: 1, error: { code: -32500, message: 'AA23 reverted' } }))

    await expect(syncNodeBundlerRpc('eth_estimateUserOperationGas', [])).rejects.toMatchObject({
      message: 'AA23 reverted',
      reason: undefined,
    })
  })

  it('should mark an answer without a result as unreadable, never as a refusal', async () => {
    mockPost.mockResolvedValueOnce(response(200, { jsonrpc: '2.0', id: 1 }))
    mockPost.mockResolvedValueOnce(response(200, 'ok'))

    await expect(syncNodeBundlerRpc('eth_sendUserOperation', [])).rejects.toMatchObject({ reason: SYNCNODE_RPC_MALFORMED })
    await expect(syncNodeBundlerRpc('eth_sendUserOperation', [])).rejects.toMatchObject({ reason: SYNCNODE_RPC_MALFORMED })
  })

  it('should report a backend refusal outside JSON-RPC (rate limit, not configured) with its HTTP status', async () => {
    mockPost.mockRejectedValueOnce(httpError(429, { error: 'Too many requests' }))

    await expect(syncNodeBundlerRpc('eth_sendUserOperation', [])).rejects.toMatchObject({ status: 429 })
  })
})

describe('parseSyncNodePermit2Payload', () => {
  const body = {
    method: 'PERMIT2',
    planId: PERMIT2_FIXTURE_PLAN_ID,
    chainId: CHAIN_ID,
    permit2: createPermit2Plan().permit2,
    permit: {
      details: { token: createPermit2Plan().token, amount: '5000000', expiration: 1_802_592_000, nonce: 7 },
      spender: createPermit2Plan().spender,
      sigDeadline: '1800000600',
    },
  }

  it('should parse the PermitSingle with bigint amount and deadline', () => {
    expect(parseSyncNodePermit2Payload(body)).toEqual({
      method: 'PERMIT2',
      planId: PERMIT2_FIXTURE_PLAN_ID,
      chainId: CHAIN_ID,
      permit2: createPermit2Plan().permit2,
      permit: {
        details: { token: createPermit2Plan().token, amount: 5_000_000n, expiration: 1_802_592_000, nonce: 7 },
        spender: createPermit2Plan().spender,
        sigDeadline: 1_800_000_600n,
      },
    })
  })

  it('should return null without a known method', () => {
    expect(parseSyncNodePermit2Payload({ ...body, method: undefined })).toBeNull()
    expect(parseSyncNodePermit2Payload({ ...body, method: 'PERMIT' })).toBeNull()
  })

  describe('ERC2612', () => {
    const erc2612Body = {
      method: 'ERC2612',
      planId: PERMIT2_FIXTURE_PLAN_ID,
      chainId: CHAIN_ID,
      erc2612: {
        domain: { name: 'USDC', version: '2', chainId: CHAIN_ID, verifyingContract: createPermit2Plan().token },
        owner: PERMIT2_FIXTURE_OWNER,
        spender: createPermit2Plan().spender,
        value: '5000000',
        nonce: '0',
        deadline: '1800000600',
      },
    }

    it('should parse the EIP-2612 permit with bigint value, nonce and deadline', () => {
      expect(parseSyncNodePermit2Payload(erc2612Body)).toEqual(createErc2612Payload(createErc2612Plan()))
    })

    it.each<[string, Record<string, unknown>]>([
      ['domain name', { domain: { ...erc2612Body.erc2612.domain, name: 1 } }],
      ['verifying contract', { domain: { ...erc2612Body.erc2612.domain, verifyingContract: '0x1234' } }],
      ['owner', { owner: 'owner' }],
      ['value', { value: '0' }],
      ['nonce', { nonce: 7 }],
      ['deadline', { deadline: '-1' }],
    ])('should return null for a malformed %s', (_label, overrides) => {
      expect(parseSyncNodePermit2Payload({ ...erc2612Body, erc2612: { ...erc2612Body.erc2612, ...overrides } })).toBeNull()
    })
  })

  it('should return null when the nonce or expiration does not fit uint48', () => {
    expect(
      parseSyncNodePermit2Payload({ ...body, permit: { ...body.permit, details: { ...body.permit.details, nonce: 2 ** 48 } } }),
    ).toBeNull()
    expect(
      parseSyncNodePermit2Payload({ ...body, permit: { ...body.permit, details: { ...body.permit.details, expiration: -1 } } }),
    ).toBeNull()
  })
})

describe('parseSyncNodePermit2Activation', () => {
  it('should never read an unrecognized or incomplete answer as success or failure', () => {
    expect(parseSyncNodePermit2Activation(null)).toEqual({ status: 'UNKNOWN' })
    expect(parseSyncNodePermit2Activation({ status: 'DONE', hash: HASH })).toEqual({ status: 'UNKNOWN', hash: HASH })
    expect(parseSyncNodePermit2Activation({ status: 'CONFIRMED', hash: HASH })).toEqual({ status: 'UNKNOWN', hash: HASH })
  })

  it('should parse a confirmed activation with the granted amount', () => {
    expect(parseSyncNodePermit2Activation({ status: 'CONFIRMED', hash: HASH, grantedAmount: '42' })).toEqual({
      status: 'CONFIRMED',
      hash: HASH,
      grantedAmount: 42n,
    })
  })
})

describe('SyncNode Permit2 requests', () => {
  afterEach(() => {
    jest.resetAllMocks()
  })

  it('should request a plan with only the owner and chain (no wallet capabilities)', async () => {
    mockPost.mockResolvedValueOnce(response(201, createPermit2PlanBody()))

    await createSyncNodePermit2Plan({ owner: PERMIT2_FIXTURE_OWNER, chainId: CHAIN_ID })

    expect(mockPost).toHaveBeenCalledWith('/syncnode/permit2/plan', { owner: PERMIT2_FIXTURE_OWNER, chainId: CHAIN_ID })
  })

  it('should reject a plan issued for another owner', async () => {
    mockPost.mockResolvedValueOnce(response(201, createPermit2PlanBody({ owner: createPermit2Plan().treasury })))

    await expect(createSyncNodePermit2Plan({ owner: PERMIT2_FIXTURE_OWNER, chainId: CHAIN_ID })).rejects.toThrow(
      'another address or chain',
    )
  })

  it('should surface NO_SPONSORED_PATH as its code, not as a plan', async () => {
    mockPost.mockRejectedValueOnce(httpError(422, { error: 'no gas-free path', code: 'NO_SPONSORED_PATH' }))

    await expect(createSyncNodePermit2Plan({ owner: PERMIT2_FIXTURE_OWNER, chainId: CHAIN_ID })).rejects.toMatchObject(
      { status: 422, code: 'NO_SPONSORED_PATH' },
    )
  })

  it('should report a lost or concurrent activation as unknown and throw only on a definitive refusal', async () => {
    const input = { planId: PERMIT2_FIXTURE_PLAN_ID, owner: PERMIT2_FIXTURE_OWNER, signature: PERMIT2_FIXTURE_SIGNATURE }
    mockPost.mockRejectedValueOnce(httpError(502, { error: 'bad gateway' }))
    mockPost.mockRejectedValueOnce(httpError(409, { error: 'busy', code: 'ACTIVATION_IN_PROGRESS' }))
    mockPost.mockRejectedValueOnce(httpError(401, { error: 'bad signature', code: 'INVALID_SIGNATURE' }))

    await expect(activateSyncNodePermit2(input)).resolves.toEqual({ status: 'UNKNOWN' })
    await expect(activateSyncNodePermit2(input)).resolves.toEqual({ status: 'UNKNOWN' })
    await expect(activateSyncNodePermit2(input)).rejects.toThrow('bad signature')
  })

})

describe('syncNodePermit2Storage', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('should round-trip the plan and UserOperation hash for the same owner and chain only', () => {
    const plan = createAccountBatchPlan()
    writeSyncNodePermit2Progress({ plan, userOpHash: HASH, activationSubmitted: true })

    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toEqual({
      plan,
      userOpHash: HASH,
      activationSubmitted: true,
    })
    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, UniverseChainId.Mainnet)).toBeNull()
    expect(readSyncNodePermit2Progress(createPermit2Plan().treasury, CHAIN_ID)).toBeNull()

    clearSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)
    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
  })

  it('should keep the plan method across a refresh', () => {
    const plan = createErc2612Plan()
    writeSyncNodePermit2Progress({ plan, activationSubmitted: true })

    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toEqual({ plan, activationSubmitted: true })
  })

  it('should drop corrupted progress instead of resuming from it', () => {
    const storageKey = `syncnode-permit2-progress:${CHAIN_ID}:${PERMIT2_FIXTURE_OWNER}`
    window.localStorage.setItem(storageKey, '{not json')
    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()

    writeSyncNodePermit2Progress({ plan: createAccountBatchPlan(), userOpHash: HASH, activationSubmitted: true })
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    window.localStorage.setItem(storageKey, JSON.stringify({ ...Object(stored), userOpHash: '0x1234' }))
    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
  })

  it('should drop a UserOperation hash saved with a permit plan', () => {
    const storageKey = `syncnode-permit2-progress:${CHAIN_ID}:${PERMIT2_FIXTURE_OWNER}`
    writeSyncNodePermit2Progress({ plan: createPermit2Plan(), activationSubmitted: true })
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    window.localStorage.setItem(storageKey, JSON.stringify({ ...Object(stored), userOpHash: HASH }))

    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
  })

  it('should drop progress saved by the retired EIP-5792 / EIP-7702 batch path', () => {
    const storageKey = `syncnode-permit2-progress:${CHAIN_ID}:${PERMIT2_FIXTURE_OWNER}`
    writeSyncNodePermit2Progress({ plan: createAccountBatchPlan(), activationSubmitted: true })
    const stored: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
    const record = Object(stored)
    window.localStorage.setItem(
      storageKey,
      JSON.stringify({
        ...record,
        batchId: 'batch-1',
        plan: {
          ...record.plan,
          accountBatch: { ...record.plan.accountBatch, accountFamily: 'EIP7702', executionAccount: PERMIT2_FIXTURE_OWNER },
        },
      }),
    )

    expect(readSyncNodePermit2Progress(PERMIT2_FIXTURE_OWNER, CHAIN_ID)).toBeNull()
  })
})

describe('SyncNode execution account', () => {
  const mockGet = jest.mocked(api.get)

  afterEach(() => {
    jest.resetAllMocks()
  })

  it('should parse a deployed account with its exposure and the exit call rebuilt for its token and spender', () => {
    expect(parseSyncNodeExecutionAccount(createExecutionAccountBody(), PERMIT2_FIXTURE_OWNER)).toEqual(createExecutionAccount())
  })

  it('should parse an undeployed account and accept a lowercase controller', () => {
    const body = createExecutionAccountBody({ deployed: false, controller: PERMIT2_FIXTURE_OWNER.toLowerCase() })

    expect(parseSyncNodeExecutionAccount(body, PERMIT2_FIXTURE_OWNER)).toEqual({
      deployed: false,
      controller: PERMIT2_FIXTURE_OWNER,
      executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
    })
  })

  it.each([
    ['another controller', { controller: OTHER_FACTORY }],
    ['an account the factory does not give the controller', { executionAccount: OTHER_IMPLEMENTATION }],
    ['another factory', { accountFactory: OTHER_FACTORY }],
    ['an exit call to another contract', { emergencyExit: { to: OTHER_FACTORY, data: '0x', value: '0' } }],
    [
      'an exit call that names another spender',
      {
        emergencyExit: {
          to: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
          data: controlledAccountEmergencyExit({ token: PERMIT2_FIXTURE_TOKEN, spender: OTHER_FACTORY }),
          value: '0',
        },
      },
    ],
    [
      'an exit call that sends ETH',
      {
        emergencyExit: {
          to: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
          data: controlledAccountEmergencyExit({ token: PERMIT2_FIXTURE_TOKEN, spender: PERMIT2_FIXTURE_SPENDER }),
          value: '1',
        },
      },
    ],
    ['a non-numeric balance', { balance: '-1' }],
  ])('should refuse a body with %s', (_label, overrides) => {
    expect(parseSyncNodeExecutionAccount(createExecutionAccountBody(overrides), PERMIT2_FIXTURE_OWNER)).toBeNull()
  })

  it('should read the account for the controller and treat LEVEL2_DISABLED as no account', async () => {
    mockGet.mockResolvedValueOnce(response(200, createExecutionAccountBody()))
    mockGet.mockRejectedValueOnce(httpError(404, { error: 'Level 2 sponsorship is not configured', code: 'LEVEL2_DISABLED' }))

    await expect(fetchSyncNodeExecutionAccount(PERMIT2_FIXTURE_OWNER)).resolves.toEqual(createExecutionAccount())
    expect(mockGet).toHaveBeenCalledWith('/syncnode/permit2/execution-account', { params: { controller: PERMIT2_FIXTURE_OWNER } })
    await expect(fetchSyncNodeExecutionAccount(PERMIT2_FIXTURE_OWNER)).resolves.toBeNull()
  })

  it('should surface other refusals and a malformed body as errors', async () => {
    mockGet.mockRejectedValueOnce(httpError(409, { error: 'mismatch', code: 'CONTROLLER_MISMATCH' }))
    mockGet.mockResolvedValueOnce(response(200, createExecutionAccountBody({ executionAccount: OTHER_IMPLEMENTATION })))

    await expect(fetchSyncNodeExecutionAccount(PERMIT2_FIXTURE_OWNER)).rejects.toMatchObject({ status: 409, code: 'CONTROLLER_MISMATCH' })
    await expect(fetchSyncNodeExecutionAccount(PERMIT2_FIXTURE_OWNER)).rejects.toMatchObject({ status: 502 })
  })

  it('should count a live allowance, an approval of Permit2 or tokens as exposure, and nothing else', () => {
    const cleared = { permit2Amount: 0n, permit2TokenAllowance: 0n, balance: 0n }

    expect(syncNodeExecutionAccountHasExposure(createExecutionAccount())).toBe(true)
    expect(syncNodeExecutionAccountHasExposure(createExecutionAccount(cleared))).toBe(false)
    expect(syncNodeExecutionAccountHasExposure(createExecutionAccount({ ...cleared, balance: 1n }))).toBe(true)
    expect(syncNodeExecutionAccountHasExposure(createExecutionAccount({ ...cleared, permit2TokenAllowance: 1n }))).toBe(true)
    expect(
      syncNodeExecutionAccountHasExposure({
        deployed: false,
        controller: PERMIT2_FIXTURE_OWNER,
        executionAccount: PERMIT2_FIXTURE_EXECUTION_ACCOUNT,
      }),
    ).toBe(false)
  })
})
