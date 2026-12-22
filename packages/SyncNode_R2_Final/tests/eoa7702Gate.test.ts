import pg from 'pg'
import { concat, getAddress, keccak256, recoverMessageAddress, toHex, type Address, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { delegationDesignator } from '../src/level3/eoa7702/ambireAccount7702.js'
import { operationFingerprint } from '../src/level3/direct4337.js'
import {
  createEoa7702Gate,
  eoa7702GasLimitRefusals,
  type Eoa7702FirstUpgradePvgException,
  type Eoa7702GateDeps,
  type Eoa7702GateLimits,
} from '../src/level3/eoa7702/eoa7702Gate.js'
import type { Eoa7702Plan } from '../src/level3/eoa7702/eoa7702Plan.js'
import { PostgresEoa7702Store } from '../src/level3/eoa7702/eoa7702Store.js'
import { handlePaymasterRequest } from '../src/level3/eoa7702/paymasterEndpoint.js'
import type { Eoa7702AdmittedToken } from '../src/level3/eoa7702/tokenAdmission.js'
import { STUB_SIGNATURE, decodeSponsorPaymasterData, maxUserOperationCost, sponsorPaymasterHash } from '../src/sponsored/userOperation.js'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import { CREATED_AT, SEPOLIA, eoa7702Operation, eoa7702Plan, eoa7702Terms } from './eoa7702Fixtures.js'

const PLAN_ID = '0b7c9a52-4f3e-4f0b-9d6b-2c1f7a5e8d10'
const PLAN_TOKEN = 'session-token-0123456789abcdef'
const IMPLEMENTATION_CODE: Hex = '0x6080604052348015600f57600080fd5b50'
const owner = privateKeyToAccount(generatePrivateKey())
const sponsorKey = privateKeyToAccount(generatePrivateKey())
const METAMASK_DELEGATOR = getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B')

let postgres: LocalPostgres
let pool: pg.Pool
let store: PostgresEoa7702Store

const TOKEN_CODE: Hex = '0x60806040526004361061001e5760003560e01c'
const SPENDER_CODE: Hex = '0x608060405234801561001057600080fd5b506004'

function plan(planId = PLAN_ID): Eoa7702Plan {
  const base = eoa7702Terms()
  return eoa7702Plan({
    planId,
    owner: owner.address,
    policy: { ...base.policy, owner: owner.address },
    binding: { ...base.binding, paymasterSigner: sponsorKey.address, delegateCodeHash: keccak256(IMPLEMENTATION_CODE) },
    tokenCodeHash: keccak256(TOKEN_CODE),
    spenderCodeHash: keccak256(SPENDER_CODE),
  })
}

function admitted(): Eoa7702AdmittedToken {
  return {
    chainId: SEPOLIA,
    address: plan().policy.token,
    runtimeCodeHash: keccak256(TOKEN_CODE),
    approveSemantics: 'REVERTS_ON_FAILURE',
    admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol',
    reviewedAt: '2026-10-20',
    proxy: null,
  }
}

interface World {
  code: Map<string, Hex>
  pendingNonce: number
  entryPointNonce: bigint
  signerFails: boolean
  logs: Record<string, unknown>[]
}

let world: World

const GATE_LIMITS: Eoa7702GateLimits = {
  validitySeconds: 600,
  paymasterVerificationGasLimit: 60_000n,
  maxStubsPerPlan: 5,
  maxOpCostWei: 10n ** 16n,
  maxPriorityFeeWei: 2_000_000_000n,
  baseFeeMultiplier: 3n,
  maxPreVerificationGas: 200_000n,
  maxOpGas: 2_000_000n,
  ratePerMinute: 100,
}

function gate(overrides: Partial<Eoa7702GateDeps> = {}) {
  const p = plan()
  return createEoa7702Gate({
    chainId: SEPOLIA,
    policyId: p.policyId,
    binding: p.binding,
    allowedSenders: new Set([owner.address.toLowerCase()]),
    tokens: [admitted()],
    store,
    chain: {
      latestBlock: async () => ({ timestamp: CREATED_AT + 10n }),
      baseFeePerGas: async () => 1_000_000_000n,
      getCode: async (address: Address) => world.code.get(address.toLowerCase()),
      pendingNonce: async () => world.pendingNonce,
      entryPointNonce: async () => world.entryPointNonce,
      getStorageAt: async () => undefined,
    },
    signPaymasterHash: async (hash) => {
      if (world.signerFails) throw new Error('signer offline')
      return sponsorKey.signMessage({ message: { raw: hash } })
    },
    limits: GATE_LIMITS,
    nowMs: () => 0,
    log: (event) => world.logs.push(event),
    ...overrides,
  })
}

function wireOp(p: Eoa7702Plan, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const op = eoa7702Operation(p)
  return {
    sender: op.sender,
    nonce: toHex(op.nonce),
    callData: op.callData,
    callGasLimit: toHex(op.callGasLimit),
    verificationGasLimit: toHex(op.verificationGasLimit),
    preVerificationGas: toHex(op.preVerificationGas),
    maxFeePerGas: toHex(op.maxFeePerGas),
    maxPriorityFeePerGas: toHex(op.maxPriorityFeePerGas),
    paymaster: p.binding.paymaster,
    paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit),
    paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit),
    signature: `0x${'00'.repeat(66)}`,
    ...overrides,
  }
}

async function authorization(overrides: { address?: Address; chainId?: number; nonce?: number } = {}) {
  const p = plan()
  const signed = await owner.signAuthorization({
    address: overrides.address ?? p.binding.delegateImplementation,
    chainId: overrides.chainId ?? SEPOLIA,
    nonce: overrides.nonce ?? 0,
  })
  const yParity = signed.yParity ?? 0
  return { address: signed.address, chainId: toHex(signed.chainId), nonce: toHex(signed.nonce), r: signed.r, s: signed.s, v: toHex(yParity + 27), yParity: toHex(yParity) }
}

function request(method: string, op: Record<string, unknown>, extra: { entryPoint?: string; chain?: string; context?: Record<string, unknown> } = {}) {
  return {
    jsonrpc: '2.0',
    id: 1,
    method,
    params: [
      op,
      extra.entryPoint ?? plan().binding.entryPoint,
      extra.chain ?? toHex(SEPOLIA),
      extra.context ?? { planId: PLAN_ID, planToken: PLAN_TOKEN, planHash: plan().planHash },
    ],
  }
}

type RpcBody = { result?: Record<string, unknown>; error?: { message: string } }
async function call(handler: ReturnType<typeof gate>, body: unknown): Promise<RpcBody> {
  const response = await handler(body)
  return response.body as RpcBody
}

beforeAll(async () => {
  postgres = await startLocalPostgres()
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
  store = new PostgresEoa7702Store(pool, { dailyWei: 10n ** 17n, sharedGlobalDailyWei: 10n ** 18n })
  await store.migrate()
}, 60_000)
afterAll(async () => {
  await pool?.end()
  await postgres?.close()
})
beforeEach(async () => {
  await pool.query('TRUNCATE level3_eoa7702_plans, level3_eoa7702_budget, level3_direct_nonces, sponsor_budget_counters, level3_eoa7702_pvg_exceptions')
  world = {
    code: new Map([
      [plan().binding.delegateImplementation.toLowerCase(), IMPLEMENTATION_CODE],
      [plan().policy.token.toLowerCase(), TOKEN_CODE],
      [plan().spender.toLowerCase(), SPENDER_CODE],
    ]),
    pendingNonce: 0,
    entryPointNonce: 0n,
    signerFails: false,
    logs: [],
  }
  await store.issue(plan(), keccak256(toHex(PLAN_TOKEN)), `0x${'5e'.repeat(32)}`)
})

describe('eoa7702 gate: stub', () => {
  it('returns non-final stub data for the project paymaster with an invalid signature', async () => {
    const body = await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))
    expect(body.result?.isFinal).toBe(false)
    expect(body.result?.paymaster).toBe(plan().binding.paymaster)
    expect(body.result?.paymasterPostOpGasLimit).toBe('0x0')
    const data = decodeSponsorPaymasterData(body.result?.paymasterData as Hex)
    expect(data?.signature).toBe(STUB_SIGNATURE)
    expect(data?.validUntil).toBe(Number(CREATED_AT + 600n))
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
  })

  it('should name the sponsor per ERC-7677 when a sponsor name is configured', async () => {
    const body = await call(gate({ sponsorName: 'SyncNode L3 Sepolia 测试 · DRY-RUN' }), request('pm_getPaymasterStubData', wireOp(plan())))
    expect(body.result?.sponsor).toEqual({ name: 'SyncNode L3 Sepolia 测试 · DRY-RUN' })
  })

  it('should refuse to start with an empty sponsor name', () => {
    expect(() => gate({ sponsorName: '  ' })).toThrow('SPONSOR_NAME_INVALID')
  })

  it('limits stub requests per plan', async () => {
    const handler = gate()
    for (let i = 0; i < 5; i++) await call(handler, request('pm_getPaymasterStubData', wireOp(plan())))
    expect((await call(handler, request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('STUB_LIMIT')
  })
})

describe('eoa7702 gate: refusals', () => {
  const tamperedCallData = (): Hex => concat([plan().callData.slice(0, -2) as Hex, '0x01'])

  it.each<[string, () => unknown, string]>([
    ['another chain', () => request('pm_getPaymasterStubData', wireOp(plan()), { chain: '0x1' }), 'CHAIN_MISMATCH'],
    ['EntryPoint v0.6', () => request('pm_getPaymasterStubData', wireOp(plan()), { entryPoint: '0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789' }), 'ENTRYPOINT_UNSUPPORTED'],
    ['a sender outside the allow-list', () => request('pm_getPaymasterStubData', wireOp(plan(), { sender: sponsorKey.address })), 'SENDER_NOT_ALLOWED'],
    ['a wrong plan token', () => request('pm_getPaymasterStubData', wireOp(plan()), { context: { planId: PLAN_ID, planToken: 'someone-elses-token-000' } }), 'PLAN_TOKEN_MISMATCH'],
    ['a missing plan token', () => request('pm_getPaymasterStubData', wireOp(plan()), { context: { planId: PLAN_ID } }), 'PLAN_CONTEXT_REQUIRED'],
    ['changed call data', () => request('pm_getPaymasterStubData', wireOp(plan(), { callData: tamperedCallData() })), 'CALLDATA_NOT_EXECUTE_BY_SENDER'],
    ['a factory', () => request('pm_getPaymasterStubData', wireOp(plan(), { factory: sponsorKey.address, factoryData: '0x' })), 'FACTORY_NOT_ALLOWED'],
    ['another paymaster', () => request('pm_getPaymasterStubData', wireOp(plan(), { paymaster: sponsorKey.address })), 'PAYMASTER_MISMATCH'],
  ])('refuses %s', async (_name, body, code) => {
    expect((await call(gate(), body())).error?.message).toBe(code)
  })

  it('refuses a plan whose token is not admitted (D6 option A)', async () => {
    const body = await call(gate({ tokens: [{ ...admitted(), address: sponsorKey.address }] }), request('pm_getPaymasterStubData', wireOp(plan())))
    expect(body.error?.message).toBe('TOKEN_NOT_ADMITTED')
  })

  it('refuses when the token code on chain no longer matches its admission', async () => {
    world.code.set(plan().policy.token.toLowerCase(), '0x6080')
    expect((await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('TOKEN_CODE_MISMATCH')
  })

  it('refuses an EOA delegated to another implementation', async () => {
    world.code.set(owner.address.toLowerCase(), delegationDesignator(METAMASK_DELEGATOR))
    expect((await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('DELEGATION_FOREIGN')
  })

  it('refuses when the delegate implementation code is not the pinned one', async () => {
    world.code.set(plan().binding.delegateImplementation.toLowerCase(), '0x6080')
    expect((await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('DELEGATE_CODE_MISMATCH')
  })

  it.each<[string, Hex | undefined]>([
    ['not the plan codehash', '0x6080'],
    ['missing', undefined],
  ])('should refuse a spender whose runtime code is %s', async (_name, code) => {
    if (code === undefined) world.code.delete(plan().spender.toLowerCase())
    else world.code.set(plan().spender.toLowerCase(), code)
    expect((await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('SPENDER_CODE_MISMATCH')
  })

  it('refuses a nonce the EntryPoint does not expect', async () => {
    world.entryPointNonce = 1n
    expect((await call(gate(), request('pm_getPaymasterStubData', wireOp(plan())))).error?.message).toBe('NONCE_MISMATCH')
  })

  it.each<[string, () => Promise<Record<string, string>>, string]>([
    ['a chain-agnostic authorization', () => authorization({ chainId: 0 }), 'AUTH_CHAIN_UNIVERSAL'],
    ['an authorization for another implementation', () => authorization({ address: METAMASK_DELEGATOR }), 'AUTH_IMPLEMENTATION_MISMATCH'],
    ['an authorization with a stale nonce', () => authorization({ nonce: 3 }), 'AUTH_NONCE_MISMATCH'],
    ['a malformed authorization', async () => ({ ...(await authorization()), r: '0x12zz' }), 'AUTH_MALFORMED'],
  ])('refuses %s on the final request', async (_name, auth, code) => {
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: await auth() })))
    expect(body.error?.message).toBe(code)
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
  })
})

describe('eoa7702 gate: final', () => {
  it('refuses an undelegated EOA without an authorization and records the adapter as incompatible', async () => {
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan())))
    expect(body.error?.message).toBe('AUTHORIZATION_REQUIRED')
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
    expect(world.logs.some((event) => event.event === 'level3-eoa7702-adapter-incompatible')).toBe(true)
  })

  it('sponsors the first upgrade with a valid authorization and signs with the paymaster signer', async () => {
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: await authorization() })))
    expect(body.error).toBeUndefined()
    const record = await store.get(PLAN_ID)
    expect(record.state).toBe('SPONSORED')
    expect(record.delegationAtReserve).toBe('UNDELEGATED')
    expect(record.authorization?.address).toBe(plan().binding.delegateImplementation)
    const data = decodeSponsorPaymasterData(body.result?.paymasterData as Hex)
    if (data === null || record.operation === undefined) throw new Error('missing sponsorship')
    const hash = sponsorPaymasterHash({ op: record.operation, chainId: SEPOLIA, paymaster: plan().binding.paymaster, validUntil: data.validUntil, validAfter: 0 })
    expect(await recoverMessageAddress({ message: { raw: hash }, signature: data.signature })).toBe(sponsorKey.address)
  })

  it('returns the persisted sponsorship for an identical retry without reserving again', async () => {
    const handler = gate()
    const op = wireOp(plan(), { eip7702Auth: await authorization() })
    const first = await call(handler, request('pm_getPaymasterData', op))
    const second = await call(handler, request('pm_getPaymasterData', op))
    expect(second.result).toEqual(first.result)
    const budget = await pool.query<{ reserved: string }>('SELECT reserved FROM level3_eoa7702_budget')
    expect(budget.rows).toHaveLength(1)
  })

  it('refuses a retry with other gas values instead of signing a second operation', async () => {
    const handler = gate()
    const auth = await authorization()
    await call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth })))
    const changed = await call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth, callGasLimit: toHex(0x050000n) })))
    expect(changed.error?.message).toBe('RESERVATION_CONFLICT')
  })

  it('keeps the reservation when the signer fails and recovers it with the same request', async () => {
    const handler = gate()
    const op = wireOp(plan(), { eip7702Auth: await authorization() })
    world.signerFails = true
    expect((await call(handler, request('pm_getPaymasterData', op))).error?.message).toBe('SPONSOR_SIGNING_PENDING_RECOVERY')
    const held = await store.get(PLAN_ID)
    expect(held.state).toBe('RESERVED')
    const nonces = await pool.query('SELECT plan_id FROM level3_direct_nonces')
    expect(nonces.rows).toHaveLength(1)
    world.signerFails = false
    const recovered = await call(handler, request('pm_getPaymasterData', op))
    expect(recovered.error).toBeUndefined()
    const record = await store.get(PLAN_ID)
    expect(record.state).toBe('SPONSORED')
    expect(record.validUntil).toBe(held.validUntil)
  })

  it('sponsors an EOA already delegated to the pinned implementation without an authorization', async () => {
    world.code.set(owner.address.toLowerCase(), delegationDesignator(plan().binding.delegateImplementation))
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan())))
    expect(body.error).toBeUndefined()
    expect((await store.get(PLAN_ID)).delegationAtReserve).toBe('AMBIRE_DELEGATED')
  })

  it('should refuse the final request without a reservation when the spender runtime differs from the plan codehash', async () => {
    world.code.set(owner.address.toLowerCase(), delegationDesignator(plan().binding.delegateImplementation))
    world.code.set(plan().spender.toLowerCase(), `${SPENDER_CODE}00`)
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan())))
    expect(body.error?.message).toBe('SPENDER_CODE_MISMATCH')
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
  })

  it.each<[string, Record<string, unknown>, string]>([
    ['a priority fee above the cap', { maxPriorityFeePerGas: toHex(3_000_000_000n) }, 'PRIORITY_FEE_TOO_HIGH'],
    ['a max fee far above the base fee', { maxFeePerGas: toHex(10_000_000_000n) }, 'MAX_FEE_TOO_HIGH'],
    ['other paymaster gas limits', { paymasterVerificationGasLimit: toHex(90_000n) }, 'PAYMASTER_GAS_MISMATCH'],
    ['missing gas fields', { callGasLimit: undefined }, 'GAS_FIELDS_REQUIRED'],
  ])('refuses %s', async (_name, change, code) => {
    const body = await call(gate(), request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: await authorization(), ...change })))
    expect(body.error?.message).toBe(code)
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
  })
})

describe('eoa7702 gate: first-upgrade preVerificationGas exception', () => {
  const WALLET_PVG = 455_076n
  const PLAN_B = '1c8d0b63-5a4f-4a1c-8e7c-3d2a8b6f9e21'
  const exception = (overrides: Partial<Eoa7702FirstUpgradePvgException> = {}): Eoa7702FirstUpgradePvgException => ({
    owner: owner.address,
    policyHash: plan().policyHash,
    spender: plan().spender,
    maxPreVerificationGas: 500_000n,
    ...overrides,
  })
  const withException = (overrides: Partial<Eoa7702GateDeps> = {}) => gate({ firstUpgradePvgException: exception(), ...overrides })
  const highPvg = async (extra: Record<string, unknown> = {}) =>
    wireOp(plan(), { eip7702Auth: await authorization(), preVerificationGas: toHex(WALLET_PVG), ...extra })
  const exceptionRows = async () =>
    (await pool.query<{ plan_id: string; operation_fingerprint: string; pre_verification_gas: string }>('SELECT * FROM level3_eoa7702_pvg_exceptions')).rows
  const reservedBudget = async () => (await pool.query<{ reserved: string }>('SELECT reserved FROM level3_eoa7702_budget')).rows.map((row) => BigInt(row.reserved))

  it('should keep refusing the wallet preVerificationGas when no exception is configured', async () => {
    const body = await call(gate(), request('pm_getPaymasterData', await highPvg()))
    expect(body.error?.message).toBe('PRE_VERIFICATION_GAS_TOO_HIGH')
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
    expect(await exceptionRows()).toEqual([])
  })

  it('should sponsor the first upgrade up to 500,000 and claim the exception with the reservation', async () => {
    const body = await call(withException(), request('pm_getPaymasterData', await highPvg()))
    expect(body.error).toBeUndefined()
    const record = await store.get(PLAN_ID)
    expect(record.state).toBe('SPONSORED')
    expect(record.preVerificationGasException).toBe(true)
    if (record.operation === undefined) throw new Error('missing operation')
    expect(await exceptionRows()).toMatchObject([
      { plan_id: PLAN_ID, operation_fingerprint: operationFingerprint(record.operation), pre_verification_gas: WALLET_PVG.toString() },
    ])
    expect(world.logs).toContainEqual(expect.objectContaining({ event: 'level3-eoa7702-pvg-exception-claimed', planId: PLAN_ID, limit: '500000' }))
  })

  it('should not claim the exception for an operation inside the normal limit', async () => {
    const body = await call(withException(), request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: await authorization() })))
    expect(body.error).toBeUndefined()
    expect((await store.get(PLAN_ID)).preVerificationGasException).toBeUndefined()
    expect(await exceptionRows()).toEqual([])
  })

  it.each<[string, () => Promise<Record<string, unknown>>, () => void, Partial<Eoa7702FirstUpgradePvgException>, string]>([
    ['above 500,000', () => highPvg({ preVerificationGas: toHex(500_001n) }), () => {}, {}, 'PRE_VERIFICATION_GAS_TOO_HIGH'],
    ['without an authorization', async () => wireOp(plan(), { preVerificationGas: toHex(WALLET_PVG) }), () => {}, {}, 'PRE_VERIFICATION_GAS_TOO_HIGH'],
    [
      'for an EOA already delegated',
      async () => wireOp(plan(), { preVerificationGas: toHex(WALLET_PVG) }),
      () => world.code.set(owner.address.toLowerCase(), delegationDesignator(plan().binding.delegateImplementation)),
      {},
      'PRE_VERIFICATION_GAS_TOO_HIGH',
    ],
    ['for another Spender', () => highPvg(), () => {}, { spender: sponsorKey.address }, 'PRE_VERIFICATION_GAS_TOO_HIGH'],
    ['for another Policy', () => highPvg(), () => {}, { policyHash: `0x${'ab'.repeat(32)}` }, 'PRE_VERIFICATION_GAS_TOO_HIGH'],
    [
      'with an authorization signed by another key',
      async () => {
        const foreign = await sponsorKey.signAuthorization({ address: plan().binding.delegateImplementation, chainId: SEPOLIA, nonce: 0 })
        const auth = await authorization()
        return wireOp(plan(), { preVerificationGas: toHex(WALLET_PVG), eip7702Auth: { ...auth, r: foreign.r, s: foreign.s, yParity: toHex(foreign.yParity ?? 0), v: toHex((foreign.yParity ?? 0) + 27) } })
      },
      () => {},
      {},
      'AUTH_SIGNER_MISMATCH',
    ],
    [
      'when the implementation code hash changed',
      () => highPvg(),
      () => world.code.set(plan().binding.delegateImplementation.toLowerCase(), '0x6080'),
      {},
      'DELEGATE_CODE_MISMATCH',
    ],
    ['with an authorization nonce behind the EOA', () => highPvg(), () => (world.pendingNonce = 1), {}, 'AUTH_NONCE_MISMATCH'],
  ])('should refuse the exception %s', async (_name, op, arrange, overrides, code) => {
    arrange()
    const body = await call(gate({ firstUpgradePvgException: exception(overrides) }), request('pm_getPaymasterData', await op()))
    expect(body.error?.message).toBe(code)
    expect((await store.get(PLAN_ID)).state).toBe('ISSUED')
    expect(await exceptionRows()).toEqual([])
  })

  it('should keep the other gas, fee and cost limits under the exception', async () => {
    const tooExpensive = await call(
      withException({ limits: { ...GATE_LIMITS, maxOpCostWei: 2n * 10n ** 15n } }),
      request('pm_getPaymasterData', await highPvg({ maxFeePerGas: toHex(3_000_000_000n) })),
    )
    expect(tooExpensive.error?.message).toBe('OP_COST_TOO_HIGH')
    expect((await call(withException(), request('pm_getPaymasterData', await highPvg({ maxFeePerGas: toHex(10_000_000_000n) })))).error?.message).toBe(
      'MAX_FEE_TOO_HIGH',
    )
    expect(await exceptionRows()).toEqual([])
  })

  it('should return the persisted sponsorship for an identical retry without a second claim or reservation', async () => {
    const handler = withException()
    const op = await highPvg()
    const first = await call(handler, request('pm_getPaymasterData', op))
    const again = await call(handler, request('pm_getPaymasterData', op))
    expect(again.result).toEqual(first.result)
    expect(await exceptionRows()).toHaveLength(1)
    const record = await store.get(PLAN_ID)
    if (record.operation === undefined) throw new Error('missing operation')
    expect(await reservedBudget()).toEqual([maxUserOperationCost(record.operation)])
  })

  it('should refuse a changed request after the claim', async () => {
    const handler = withException()
    const auth = await authorization()
    await call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth, preVerificationGas: toHex(WALLET_PVG) })))
    const changedHigh = await call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth, preVerificationGas: toHex(WALLET_PVG + 1n) })))
    expect(changedHigh.error?.message).toBe('PRE_VERIFICATION_GAS_TOO_HIGH')
    const changedLow = await call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth })))
    expect(changedLow.error?.message).toBe('RESERVATION_CONFLICT')
    expect(await exceptionRows()).toMatchObject([{ plan_id: PLAN_ID, pre_verification_gas: WALLET_PVG.toString() }])
    expect((await store.get(PLAN_ID)).operation?.preVerificationGas).toBe(WALLET_PVG)
  })

  it('should answer concurrent identical requests with one claim, one reservation and the same sponsorship', async () => {
    const handler = withException()
    const op = await highPvg()
    const [left, right] = await Promise.all([call(handler, request('pm_getPaymasterData', op)), call(handler, request('pm_getPaymasterData', op))])
    expect(left.error).toBeUndefined()
    expect(right.result).toEqual(left.result)
    expect(await exceptionRows()).toHaveLength(1)
    const record = await store.get(PLAN_ID)
    if (record.operation === undefined) throw new Error('missing operation')
    expect(await reservedBudget()).toEqual([maxUserOperationCost(record.operation)])
    expect((await pool.query('SELECT plan_id FROM level3_direct_nonces')).rows).toHaveLength(1)
  })

  it('should let only one of two concurrent different requests reserve', async () => {
    const handler = withException()
    const auth = await authorization()
    const results = await Promise.all([
      call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth, preVerificationGas: toHex(WALLET_PVG) }))),
      call(handler, request('pm_getPaymasterData', wireOp(plan(), { eip7702Auth: auth, preVerificationGas: toHex(WALLET_PVG + 1n) }))),
    ])
    expect(results.filter((body) => body.error === undefined)).toHaveLength(1)
    expect(results.map((body) => body.error?.message).filter((code) => code !== undefined)).toEqual(['RESERVATION_CONFLICT'])
    expect(await exceptionRows()).toHaveLength(1)
  })

  it('should not grant a new exception to a reissued plan, even after the first one expired', async () => {
    await call(withException(), request('pm_getPaymasterData', await highPvg()))
    const sponsored = await store.get(PLAN_ID)
    const budgetAfterClaim = await reservedBudget()
    const expired = await store.expire(PLAN_ID, {
      chainId: SEPOLIA,
      account: owner.address,
      entryPoint: plan().binding.entryPoint,
      blockHash: `0x${'f1'.repeat(32)}`,
      timestamp: (sponsored.validUntil ?? 0n) + 1n,
      nonce: 0n,
    })
    expect(expired.state).toBe('EXPIRED')

    const reissued = plan(PLAN_B)
    await store.issue(reissued, keccak256(toHex(PLAN_TOKEN)), `0x${'5e'.repeat(32)}`)
    const body = await call(
      withException(),
      request('pm_getPaymasterData', wireOp(reissued, { eip7702Auth: await authorization(), preVerificationGas: toHex(WALLET_PVG) }), {
        context: { planId: PLAN_B, planToken: PLAN_TOKEN, planHash: reissued.planHash },
      }),
    )
    expect(body.error?.message).toBe('PVG_EXCEPTION_ALREADY_USED')
    expect((await store.get(PLAN_B)).state).toBe('ISSUED')
    expect(await exceptionRows()).toMatchObject([{ plan_id: PLAN_ID }])
    expect(await reservedBudget()).toEqual(budgetAfterClaim)
  })

  it.each<[string, Partial<Eoa7702GateDeps>, string]>([
    ['a limit above 500,000', { firstUpgradePvgException: exception({ maxPreVerificationGas: 500_001n }) }, 'PVG_EXCEPTION_LIMIT_INVALID'],
    ['a limit not above the normal cap', { firstUpgradePvgException: exception({ maxPreVerificationGas: 200_000n }) }, 'PVG_EXCEPTION_LIMIT_INVALID'],
    ['an owner outside the allow-list', { firstUpgradePvgException: exception({ owner: sponsorKey.address }) }, 'PVG_EXCEPTION_OWNER_NOT_ALLOWED'],
    ['a chain other than Sepolia', { chainId: 1, binding: { ...plan().binding, chainId: 1 }, firstUpgradePvgException: exception() }, 'PVG_EXCEPTION_SEPOLIA_ONLY'],
  ])('should refuse to start with %s', (_name, overrides, code) => {
    expect(() => gate(overrides)).toThrow(code)
  })
})

describe('eoa7702 gate behind the paymaster endpoint', () => {
  function endpoint() {
    const signed: Hex[] = []
    const handler = gate({
      signPaymasterHash: async (hash) => {
        signed.push(hash)
        return sponsorKey.signMessage({ message: { raw: hash } })
      },
    })
    const deps = { gate: handler, newRequestId: () => 'req-it', log: (event: Record<string, unknown>) => world.logs.push(event) }
    return { deps, signed }
  }

  async function expectNothingReservedOrSigned(signed: Hex[]) {
    expect(signed).toHaveLength(0)
    const record = await store.get(PLAN_ID)
    expect(record.state).toBe('ISSUED')
    expect(record.operation).toBeUndefined()
    expect((await pool.query('SELECT 1 FROM level3_eoa7702_budget')).rows).toHaveLength(0)
    expect((await pool.query('SELECT 1 FROM sponsor_budget_counters')).rows).toHaveLength(0)
    expect((await pool.query('SELECT 1 FROM level3_direct_nonces')).rows).toHaveLength(0)
  }

  beforeEach(() => {
    world.code.set(owner.address.toLowerCase(), delegationDesignator(plan().binding.delegateImplementation))
  })

  it('should neither reserve nor sign when the final request body cannot be read', async () => {
    const { deps, signed } = endpoint()
    const response = await handlePaymasterRequest(deps, async () => Promise.reject(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })))
    expect(response.body).toMatchObject({ error: { message: 'REQUEST_BODY_UNREADABLE' } })
    await expectNothingReservedOrSigned(signed)
  })

  it('should neither reserve nor sign when a final request is truncated JSON', async () => {
    const { deps, signed } = endpoint()
    const text = JSON.stringify(request('pm_getPaymasterData', wireOp(plan())))
    const response = await handlePaymasterRequest(deps, async () => text.slice(0, -2))
    expect(response.body).toMatchObject({ error: { message: 'REQUEST_JSON_INVALID' } })
    expect(JSON.stringify(world.logs)).not.toContain(PLAN_TOKEN)
    await expectNothingReservedOrSigned(signed)
  })

  it('should reserve and sign exactly once for the same final request when it arrives intact', async () => {
    const { deps, signed } = endpoint()
    const text = JSON.stringify(request('pm_getPaymasterData', wireOp(plan())))
    const response = await handlePaymasterRequest(deps, async () => text)
    expect(response.body).toMatchObject({ result: { paymaster: plan().binding.paymaster } })
    expect(signed).toHaveLength(1)
    expect((await store.get(PLAN_ID)).operation).toBeDefined()
    expect(world.logs).toContainEqual({ event: 'level3-eoa7702-paymaster-response', requestId: 'req-it', method: 'pm_getPaymasterData', status: 200, outcome: 'result' })
    expect(JSON.stringify(world.logs)).not.toContain(PLAN_TOKEN)
  })
})

describe('eoa7702GasLimitRefusals', () => {
  const limits = {
    validitySeconds: 600,
    paymasterVerificationGasLimit: 60_000n,
    maxStubsPerPlan: 5,
    maxOpCostWei: 2n * 10n ** 15n,
    maxPriorityFeeWei: 3_000_000_000n,
    baseFeeMultiplier: 3n,
    maxPreVerificationGas: 200_000n,
    maxOpGas: 2_500_000n,
    ratePerMinute: 60,
  }

  it('should report nothing for an operation inside every limit', () => {
    expect(eoa7702GasLimitRefusals(eoa7702Operation(plan()), limits, 1_000_000_000n)).toEqual([])
  })

  it('should report every broken limit in the gate refusal order', () => {
    const op = eoa7702Operation(plan(), { preVerificationGas: 2_600_000n, maxPriorityFeePerGas: 4_000_000_000n, maxFeePerGas: 4_000_000_100n })
    expect(eoa7702GasLimitRefusals(op, limits, 15n)).toEqual(['PRE_VERIFICATION_GAS_TOO_HIGH', 'OP_GAS_TOO_HIGH', 'PRIORITY_FEE_TOO_HIGH', 'MAX_FEE_TOO_HIGH', 'OP_COST_TOO_HIGH'])
  })

  it('should skip the base-fee-dependent limits without a base fee', () => {
    const op = eoa7702Operation(plan(), { maxFeePerGas: 10n ** 12n })
    expect(eoa7702GasLimitRefusals(op, limits, null)).toEqual([])
    expect(eoa7702GasLimitRefusals(op, limits, 15n)).toEqual(['MAX_FEE_TOO_HIGH', 'OP_COST_TOO_HIGH'])
  })
})
