import { direct4337ErrorCode, direct4337ErrorStatus } from '../src/level3/direct4337Router.js'
import express from 'express'
import pg from 'pg'
import {
  concat,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
} from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { privateKeyToAccount } from 'viem/accounts'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { startLocalPostgres, type LocalPostgres } from '../scripts/pglite.js'
import {
  Direct4337Adapter,
  Direct4337Sponsor,
  assertDirect4337Operation,
  verifyDirect4337Receipt,
  type Direct4337ReceiptEvidence,
  type Direct4337SponsorConfig,
} from '../src/level3/direct4337.js'
import {
  assertDirect4337Plan,
  assertDirect4337Ready,
  createDirect4337Plan,
  type Direct4337Reads,
} from '../src/level3/direct4337Plan.js'
import { createDirect4337Plan as createLegacyPlan } from '../src/level3/direct4337PlanLegacy.js'
import { createDirect4337Router } from '../src/level3/direct4337Router.js'
import { PostgresDirect4337Store } from '../src/level3/direct4337Store.js'
import {
  controlledAccountCodeHash,
  controlledAccountRuntimeCode,
  controlledUserOperationTypedData,
  predictControlledAccount,
} from '../src/sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'
import { decodeSponsorPaymasterData, packUint128Pair } from '../src/sponsored/userOperation.js'

const controller = privateKeyToAccount(`0x${'11'.repeat(32)}`)
const sponsorKey = privateKeyToAccount(`0x${'22'.repeat(32)}`)
const address = (n: number): Address => `0x${n.toString(16).padStart(40, '0')}`
const factory = address(1),
  implementation = address(2),
  paymaster = address(3),
  permit2 = address(4),
  spender = address(5),
  token = address(6)
const executionAccount = predictControlledAccount({
  factory,
  implementation,
  controller: controller.address,
})
const code: Hex = '0x60006000'
const pin = keccak256(code)
const binding = {
  chainId: 11155111,
  entryPoint: ENTRY_POINT_V07,
  factory,
  implementation,
  codeHash: controlledAccountCodeHash(implementation),
  paymaster,
  paymasterSigner: sponsorKey.address,
  permit2,
}
const config: Direct4337SponsorConfig = {
  maxCostWei: 10n ** 18n,
  maxGas: 2_000_000n,
  maxPreVerificationGas: 100_000n,
  maxPriorityFeeWei: 2n * 10n ** 9n,
  maxFeeWei: 5n * 10n ** 9n,
  verificationGas: 200_000n,
  validitySeconds: 600n,
}

function plan(planId = 'plan-a') {
  return createDirect4337Plan({
    planId,
    policyId: 'policy-a',
    chainId: binding.chainId,
    controller: controller.address,
    executionAccount,
    binding,
    spender,
    entryPointCodeHash: pin,
    implementationCodeHash: pin,
    paymasterCodeHash: pin,
    permit2CodeHash: pin,
    spenderCodeHash: pin,
    tokenCodeHash: pin,
    currentErc20Allowance: 0n,
    minActiveWindow: 300n,
    policy: {
      owner: executionAccount,
      token,
      permit2,
      treasury: address(7),
      operator: address(8),
      guardian: controller.address,
      maxPerOperation: 20n,
      maxPerDay: 50n,
      lifetimeBudget: 100n,
      expiration: 1_800_100_000,
      mode: 'STANDING',
      permittedOperations: `0x${'00'.repeat(32)}`,
      version: 1,
    },
    approvedAmount: 100n,
    permit2Expiration: 1_800_100_000n,
    nonce: 0n,
    permit2Nonce: 7n,
    createdAt: 1_800_000_000n,
    expiresAt: 1_800_000_900n,
  })
}

function operation() {
  const p = plan()
  return {
    sender: executionAccount,
    nonce: 0n,
    callData: p.callData,
    callGasLimit: 400_000n,
    verificationGasLimit: 200_000n,
    preVerificationGas: 60_000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymasterVerificationGasLimit: config.verificationGas,
    paymasterPostOpGasLimit: 0n,
  }
}

function reads(): Direct4337Reads {
  return {
    chainId: async () => binding.chainId,
    isTokenAllowed: async (chainId, address, hash) =>
      chainId === binding.chainId && address.toLowerCase() === token.toLowerCase() && hash === pin,
    expiryProof: async (p) => ({
      chainId: p.chainId,
      account: p.executionAccount,
      entryPoint: p.binding.entryPoint,
      nonce: p.nonce,
      timestamp: 1_800_000_001n,
      blockHash: pin,
    }),
    timestamp: async () => 1_800_000_001n,
    getCode: async (account) =>
      account.toLowerCase() === executionAccount.toLowerCase()
        ? controlledAccountRuntimeCode(implementation)
        : code,
    accountController: async () => controller.address,
    verifiedBinding: async () => binding,
    nonce: async () => 0n,
    policy: async () => ({
      hash: plan().policyHash,
      activated: false,
      paused: false,
      revoked: false,
    }),
    allowances: async () => ({
      erc20: 0n,
      amount: 0n,
      expiration: 0n,
      nonce: 7n,
    }),
  }
}

const budget = { level3DailyWei: 10n ** 19n, sharedGlobalDailyWei: 10n ** 20n }

let postgres: LocalPostgres
let pool: pg.Pool
let store: PostgresDirect4337Store
beforeAll(async () => {
  postgres = await startLocalPostgres()
  pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 })
  store = new PostgresDirect4337Store(pool, budget)
  await store.migrate()
}, 60_000)
afterAll(async () => {
  await pool?.end()
  await postgres?.close()
})
beforeEach(async () => {
  await pool.query(
    'TRUNCATE level3_direct_plans, level3_direct_nonces, level3_direct_budget, sponsor_budget_counters',
  )
})

describe('V6.4.2 canonical ready-account plan', () => {
  it('binds account owner, controller, full policy and exact three calls', async () => {
    const p = plan()
    expect(p.calls).toHaveLength(3)
    expect(p.policy.owner).toBe(executionAccount)
    expect(p.controller).not.toBe(executionAccount)
    await expect(assertDirect4337Ready(p, reads())).resolves.toBeUndefined()
    expect(() => assertDirect4337Plan({ ...p, calls: [...p.calls].reverse() })).toThrow(
      'CANONICAL_PLAN_MISMATCH',
    )
    expect(() =>
      assertDirect4337Plan({
        ...p,
        policy: { ...p.policy, treasury: address(9) },
      }),
    ).toThrow()
    expect(() =>
      createDirect4337Plan({
        ...p,
        policy: { ...p.policy, owner: controller.address },
      }),
    ).toThrow('OWNER_CONTROLLER_MISMATCH')
    expect(() => createDirect4337Plan({ ...p, permit2Expiration: 0n })).toThrow()
    expect(() => createDirect4337Plan({ ...p, approvedAmount: (1n << 160n) - 1n })).toThrow()
  })

  it('fails closed on wrong chain, code, controller, nonce and existing nonzero allowance', async () => {
    const p = plan()
    await expect(assertDirect4337Ready(p, { ...reads(), chainId: async () => 1 })).rejects.toThrow(
      'CHAIN_MISMATCH',
    )
    await expect(
      assertDirect4337Ready(p, { ...reads(), getCode: async () => '0x' }),
    ).rejects.toThrow()
    await expect(
      assertDirect4337Ready(p, {
        ...reads(),
        accountController: async () => address(9),
      }),
    ).rejects.toThrow()
    await expect(assertDirect4337Ready(p, { ...reads(), nonce: async () => 1n })).rejects.toThrow(
      'NONCE_CHANGED',
    )
    await expect(
      assertDirect4337Ready(p, {
        ...reads(),
        allowances: async () => ({
          erc20: 1n,
          amount: 0n,
          expiration: 0n,
          nonce: 7n,
        }),
      }),
    ).rejects.toThrow('ERC20_ALLOWANCE_CHANGED')
  })

  it('compares raw calldata even if a decoder would ignore trailing bytes', () => {
    expect(() =>
      assertDirect4337Operation(
        plan(),
        { ...operation(), callData: `${operation().callData}00` },
        config,
      ),
    ).toThrow('CANONICAL_OPERATION_MISMATCH')
    expect(() =>
      assertDirect4337Operation(
        plan(),
        { ...operation(), deployment: { factory, data: '0x' } },
        config,
      ),
    ).toThrow('READY_ACCOUNT_ONLY')
    expect(() =>
      assertDirect4337Operation(plan(), { ...operation(), paymasterPostOpGasLimit: 1n }, config),
    ).toThrow('GAS_LIMIT')
    expect(() =>
      assertDirect4337Operation(plan(), { ...operation(), maxFeePerGas: 100_000_000_000n }, config),
    ).toThrow('FEE_LIMIT')
  })
})

describe('V6.4.2 durable sponsor and adapter', () => {
  it('serves the authenticated plan, prepare, signed submit and recovery API without exposing a signer key', async () => {
    const sponsor = new Direct4337Sponsor(reads(), store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    )
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async () => operation(),
      submit: async (record) => record.userOpHash,
    })
    const app = express()
    app.use(express.json())
    const log = vi.fn()
    const internalKey = 'local-test-internal-service-key'
    app.use(
      '/direct',
      createDirect4337Router({
        adapter,
        internalApiKey: internalKey,
        log,
        issue: async () => plan(),
        reconcile: (id) => store.get(id),
      }),
    )
    const server = app.listen(0, '127.0.0.1')
    await new Promise<void>((resolve) => server.once('listening', resolve))
    const bound = server.address()
    if (!bound || typeof bound === 'string') throw new Error('fixture did not listen')
    const url = `http://127.0.0.1:${bound.port}/direct`
    const post = (path: string, body: unknown, key = internalKey) =>
      fetch(`${url}/${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-internal-api-key': key,
        },
        body: JSON.stringify(body),
      })
    const body = {
      controller: controller.address,
      chainId: plan().chainId,
      planId: plan().planId,
      planHash: plan().planHash,
    }
    try {
      expect((await post('plan', body, 'invalid')).status).toBe(401)
      expect((await post('plan', body)).status).toBe(200)
      expect((await post('prepare', body)).status).toBe(200)
      const record = await store.get(plan().planId)
      if (!record.userOpHash) throw new Error('fixture missing userOpHash')
      const signature = await controller.signTypedData(
        controlledUserOperationTypedData({
          account: executionAccount,
          chainId: plan().chainId,
          userOpHash: record.userOpHash,
        }),
      )
      expect((await post('submit', { ...body, signature })).status).toBe(200)
      expect((await store.get(plan().planId)).state).toBe('SUBMITTING')
      expect((await post('status', body)).status).toBe(200)
      expect((await post('prepare', { ...body, planHash: pin })).status).toBe(409)
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({
          event: 'level3-direct4337-refused',
          code: 'PLAN_BINDING_MISMATCH',
        }),
      )
      expect(JSON.stringify(log.mock.calls)).not.toContain(signature)
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
    }
  })

  it('uses one approval and signature after stub, estimate and final; retains exact bytes after timeout', async () => {
    const sequence: string[] = []
    const signing = vi.fn(async (hash: Hex) => {
      sequence.push('final')
      return sponsorKey.signMessage({ message: { raw: hash } })
    })
    const sponsor = new Direct4337Sponsor(reads(), store, config, signing)
    const sent: string[] = []
    let fail = true
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async (_plan, stub) => {
        sequence.push('estimate')
        expect(stub.isFinal).toBe(false)
        return operation()
      },
      submit: async (record) => {
        sent.push(
          JSON.stringify(record, (_key, value: unknown) =>
            typeof value === 'bigint' ? value.toString() : value,
          ),
        )
        if (fail) throw new Error('timeout')
        return record.userOpHash
      },
    })
    const approve = vi.fn(async () => {
      sequence.push('approve')
      return true
    })
    const sign = vi.fn(async (typed: Parameters<typeof controller.signTypedData>[0]) => {
      sequence.push('sign')
      return controller.signTypedData(typed)
    })
    const result = await adapter.authorize(plan(), approve, sign)
    expect(result.state).toBe('UNKNOWN')
    expect(sequence).toEqual(['approve', 'estimate', 'final', 'sign'])
    expect(approve).toHaveBeenCalledTimes(1)
    expect(sign).toHaveBeenCalledTimes(1)
    fail = false
    expect((await adapter.resume(plan().planId)).state).toBe('SUBMITTING')
    expect(sent[0]).toBe(sent[1])
    expect(signing).toHaveBeenCalledTimes(1)
    const reloaded = new PostgresDirect4337Store(pool, budget)
    expect((await reloaded.get(plan().planId)).userOpHash).toBe(result.userOpHash)
  })

  it('final retry is idempotent; altered fees cannot obtain a replacement sponsorship', async () => {
    await store.issue(plan())
    const signing = vi.fn((hash: Hex) => sponsorKey.signMessage({ message: { raw: hash } }))
    const sponsor = new Direct4337Sponsor(reads(), store, config, signing)
    const first = await sponsor.final(plan().planId, plan().planHash, operation())
    expect(await sponsor.final(plan().planId, plan().planHash, operation())).toEqual(first)
    // Bundlers compare validAfter with their wall clock; a non-zero issuance timestamp is refused.
    expect(decodeSponsorPaymasterData(first.paymasterData ?? '0x')).toMatchObject({
      validAfter: 0,
      validUntil: 1_800_000_600,
    })
    await expect(
      sponsor.final(plan().planId, plan().planHash, {
        ...operation(),
        maxFeePerGas: 3_000_000_000n,
      }),
    ).rejects.toThrow('RESERVATION_CONFLICT')
    expect(signing).toHaveBeenCalledTimes(1)
  })

  it('concurrent final requests sign once and reserve budget once', async () => {
    await store.issue(plan())
    const signing = vi.fn((hash: Hex) => sponsorKey.signMessage({ message: { raw: hash } }))
    const sponsor = new Direct4337Sponsor(reads(), store, config, signing)
    const results = await Promise.allSettled([
      sponsor.final(plan().planId, plan().planHash, operation()),
      sponsor.final(plan().planId, plan().planHash, operation()),
    ])
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1)
    expect(signing).toHaveBeenCalledTimes(1)
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('1')
  })

  it('reserves sender/nonce across different plan IDs and rolls back failed budget reservations', async () => {
    const p = plan(),
      second = plan('second')
    await store.issue(p)
    await store.issue(second)
    await store.reserve(p.planId, p.planHash, operation(), 100n)
    await expect(store.reserve(second.planId, second.planHash, operation(), 100n)).rejects.toThrow()
    expect((await store.get(second.planId)).state).toBe('ISSUED')
    const lowBudget = new PostgresDirect4337Store(pool, { ...budget, level3DailyWei: 1n })
    await expect(
      lowBudget.reserve(second.planId, second.planHash, operation(), 100n),
    ).rejects.toThrow('BUDGET_EXCEEDED')
  })

  it('counts every reservation against the shared GLOBAL paymaster budget and refuses beyond it', async () => {
    const p = plan()
    await store.issue(p)
    await store.reserve(p.planId, p.planHash, operation(), 100n)
    const global = await pool.query(
      "SELECT reserved_wei, window_start FROM sponsor_budget_counters WHERE scope='GLOBAL' AND scope_key='*'",
    )
    expect(global.rows[0].reserved_wei).toBe('100')

    await pool.query('TRUNCATE level3_direct_plans, level3_direct_nonces, level3_direct_budget')
    // Level 2 has already used the shared GLOBAL day almost entirely.
    await pool.query(
      "UPDATE sponsor_budget_counters SET reserved_wei=0, spent_wei=$1 WHERE scope='GLOBAL' AND scope_key='*'",
      [(budget.sharedGlobalDailyWei - 50n).toString()],
    )
    await store.issue(p)
    await expect(store.reserve(p.planId, p.planHash, operation(), 100n)).rejects.toThrow(
      'SHARED_BUDGET_EXCEEDED',
    )
    expect((await store.get(p.planId)).state).toBe('ISSUED')
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('0')
    expect((await pool.query('SELECT reserved FROM level3_direct_budget')).rows).toHaveLength(0)
  })

  it('refuses a store whose budgets are missing or zero', () => {
    expect(() => new PostgresDirect4337Store(pool, { ...budget, sharedGlobalDailyWei: 0n })).toThrow(
      'SPONSOR_BUDGET_REQUIRED',
    )
    expect(() => new PostgresDirect4337Store(pool, { ...budget, level3DailyWei: 0n })).toThrow(
      'SPONSOR_BUDGET_REQUIRED',
    )
  })

  it('returns the latest plan of an account and never a row of another account or chain', async () => {
    expect(await store.latestForAccount(binding.chainId, executionAccount)).toBeNull()
    await store.issue(plan('first'))
    await store.issue(plan('second'))
    expect((await store.latestForAccount(binding.chainId, executionAccount))?.plan.planId).toBe('second')
    expect(await store.latestForAccount(1, executionAccount)).toBeNull()
    expect(await store.latestForAccount(binding.chainId, address(99))).toBeNull()
  })

  it('rejects unsigned promotion, illegal transitions and plan-ID reuse with changed policy', async () => {
    const p = plan()
    await store.issue(p)
    await expect(store.cas(p.planId, ['ISSUED'], { state: 'CONFIRMED' })).rejects.toThrow(
      'ILLEGAL_TRANSITION',
    )
    await expect(store.issue(createDirect4337Plan({ ...p, policyId: 'changed' }))).rejects.toThrow(
      'IDEMPOTENCY_CONFLICT',
    )
  })

  it('failed sponsor signing remains reserved and never silently retries or releases the nonce', async () => {
    const p = plan()
    await store.issue(p)
    const sponsor = new Direct4337Sponsor(reads(), store, config, async () => {
      throw new Error('signer offline')
    })
    await expect(sponsor.final(p.planId, p.planHash, operation())).rejects.toThrow('signer offline')
    expect((await store.get(p.planId)).state).toBe('RESERVED')
    await expect(sponsor.final(p.planId, p.planHash, operation())).rejects.toThrow(
      'RESERVATION_PENDING_RECOVERY',
    )
    const recovered = await new Direct4337Sponsor(reads(), store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    ).recoverReserved(p.planId)
    expect(recovered.state).toBe('SPONSORED')
  })

  it('requires exact EntryPoint event, activation event, confirmations and independent block readback', async () => {
    const p = plan()
    await store.issue(p)
    const sponsor = new Direct4337Sponsor(reads(), store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    )
    const record = await sponsor.final(p.planId, p.planHash, operation())
    if (record.userOpHash === undefined || record.paymasterData === undefined)
      throw new Error('fixture missing sponsorship')
    const op = operation()
    const packed = {
      sender: op.sender,
      nonce: op.nonce,
      initCode: '0x' as const,
      callData: op.callData,
      accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
      preVerificationGas: op.preVerificationGas,
      gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
      paymasterAndData: concat([
        paymaster,
        packUint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit),
        record.paymasterData,
      ]),
      signature: '0x' as const,
    }
    const evidence: Direct4337ReceiptEvidence = {
      chainId: p.chainId,
      txHash: pin,
      blockHash: pin,
      confirmations: 2n,
      status: 'success',
      transaction: {
        to: ENTRY_POINT_V07,
        input: encodeFunctionData({
          abi: entryPoint07Abi,
          functionName: 'handleOps',
          args: [[packed], address(9)],
        }),
      },
      logs: [
        {
          address: ENTRY_POINT_V07,
          topics: encodeEventTopics({
            abi: entryPoint07Abi,
            eventName: 'UserOperationEvent',
            args: {
              userOpHash: record.userOpHash,
              sender: executionAccount,
              paymaster,
            },
          }).filter((topic): topic is Hex => typeof topic === 'string'),
          data: encodeAbiParameters(parseAbiParameters('uint256,bool,uint256,uint256'), [
            0n,
            true,
            100n,
            100n,
          ]),
        },
        {
          address: spender,
          topics: encodeEventTopics({
            abi: parseAbi([
              'event Activated(address indexed owner,bytes32 indexed policyHash,uint48 permit2Expiration)',
            ]),
            eventName: 'Activated',
            args: { owner: executionAccount, policyHash: p.policyHash },
          }).filter((topic): topic is Hex => typeof topic === 'string'),
          data: encodeAbiParameters(parseAbiParameters('uint48'), [Number(p.permit2Expiration)]),
        },
      ],
      readback: {
        blockHash: pin,
        policyHash: p.policyHash,
        activated: true,
        paused: false,
        revoked: false,
        spentLifetime: 0n,
        erc20Allowance: 100n,
        permit2Amount: 100n,
        permit2Expiration: p.permit2Expiration,
        permit2Nonce: p.permit2Nonce,
      },
    }
    expect(verifyDirect4337Receipt(record, evidence, 2n)).toBe('CONFIRMED')
    expect(() => verifyDirect4337Receipt(record, { ...evidence, logs: [] }, 2n)).toThrow(
      'USER_OPERATION_EVENT_MISSING',
    )
    expect(() => verifyDirect4337Receipt(record, { ...evidence, confirmations: 1n }, 2n)).toThrow(
      'RECEIPT_NOT_FINAL',
    )
    expect(() =>
      verifyDirect4337Receipt(
        record,
        { ...evidence, readback: { ...evidence.readback, permit2Nonce: 8n } },
        2n,
      ),
    ).toThrow('READBACK_MISMATCH')
    expect(() =>
      verifyDirect4337Receipt(
        record,
        { ...evidence, readback: { ...evidence.readback, policyHash: pin } },
        2n,
      ),
    ).toThrow('READBACK_MISMATCH')
    const failedLog = evidence.logs[0]
    if (failedLog === undefined) throw new Error('missing fixture log')
    expect(
      verifyDirect4337Receipt(
        record,
        {
          ...evidence,
          logs: [
            {
              ...failedLog,
              data: encodeAbiParameters(parseAbiParameters('uint256,bool,uint256,uint256'), [
                0n,
                false,
                100n,
                100n,
              ]),
            },
          ],
        },
        2n,
      ),
    ).toBe('REVERTED')
    await store.cas(p.planId, ['SPONSORED'], { state: 'SIGNED', signature: '0x01' })
    await store.cas(p.planId, ['SIGNED'], { state: 'SUBMITTING' })
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async () => operation(),
      submit: async (r) => r.userOpHash,
    })
    await expect(
      adapter.confirm(
        p.planId,
        { ...evidence, readback: { ...evidence.readback, permit2Amount: 1n } },
        2n,
      ),
    ).rejects.toThrow('READBACK_MISMATCH')
    expect((await store.get(p.planId)).state).toBe('PENDING_VERIFICATION')
    expect((await adapter.confirm(p.planId, evidence, 2n)).state).toBe('CONFIRMED')
  })
})

describe('V6.4.2 review fixes', () => {
  const proof = (p: ReturnType<typeof plan>, timestamp: bigint, nonce = p.nonce) => ({
    chainId: p.chainId,
    account: p.executionAccount,
    entryPoint: p.binding.entryPoint,
    nonce,
    timestamp,
    blockHash: pin,
  })

  it('releases an expired rejected operation, retains budget, and lets the same account nonce start a new plan', async () => {
    let now = 1_800_000_001n
    const chain = {
      ...reads(),
      timestamp: async () => now,
      expiryProof: async (p: ReturnType<typeof plan>) => proof(p, now),
    }
    const sponsor = new Direct4337Sponsor(chain, store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    )
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async () => operation(),
      submit: async (r) => r.userOpHash,
    })
    await expect(
      adapter.authorize(
        plan(),
        async () => true,
        async () => {
          throw Object.assign(new Error('rejected'), { code: 4001 })
        },
      ),
    ).rejects.toThrow('rejected')
    const rejected = await store.get(plan().planId)
    expect(rejected.state).toBe('REJECTED')
    expect(rejected.validUntil).toBe(1_800_000_600n)
    const budget = (await pool.query('SELECT reserved FROM level3_direct_budget')).rows[0].reserved
    now = 1_800_000_600n
    expect((await sponsor.expire(plan().planId)).state).toBe('REJECTED')
    now += 1n
    expect((await sponsor.expire(plan().planId)).state).toBe('EXPIRED')
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('0')
    expect((await pool.query('SELECT reserved FROM level3_direct_budget')).rows[0].reserved).toBe(
      budget,
    )
    await expect(
      adapter.authorize(
        plan(),
        async () => true,
        (typed) => controller.signTypedData(typed),
      ),
    ).rejects.toThrow('PLAN_EXPIRED_NEW_PLAN_REQUIRED')
    const next = createDirect4337Plan({
      ...plan('after-rejection'),
      createdAt: now,
      expiresAt: now + 900n,
    })
    const result = await adapter.authorize(
      next,
      async () => true,
      (typed) => controller.signTypedData(typed),
    )
    expect(result.state).toBe('SUBMITTING')
    expect(result.plan.nonce).toBe(0n)
  })

  it('retries an unexpired rejected plan without reissuing sponsorship or reserving budget again', async () => {
    const signer = vi.fn((hash: Hex) => sponsorKey.signMessage({ message: { raw: hash } }))
    const sponsor = new Direct4337Sponsor(reads(), store, config, signer)
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async () => operation(),
      submit: async (r) => r.userOpHash,
    })
    await expect(
      adapter.authorize(
        plan(),
        async () => true,
        async () => {
          throw Object.assign(new Error('rejected'), { code: 4001 })
        },
      ),
    ).rejects.toThrow()
    expect(
      (
        await adapter.authorize(
          plan(),
          async () => true,
          (typed) => controller.signTypedData(typed),
        )
      ).state,
    ).toBe('SUBMITTING')
    expect(signer).toHaveBeenCalledTimes(1)
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('1')
  })

  it('retains a dropped signed operation before expiry and releases only after finalized expiry with an unchanged nonce', async () => {
    const p = plan()
    await store.issue(p)
    const sponsor = new Direct4337Sponsor(reads(), store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    )
    const signed = await sponsor.final(p.planId, p.planHash, operation())
    await store.cas(p.planId, ['SPONSORED'], {
      state: 'SIGNED',
      signature: '0x01',
    })
    await store.cas(p.planId, ['SIGNED'], { state: 'SUBMITTING' })
    await store.cas(p.planId, ['SUBMITTING'], { state: 'UNKNOWN' })
    expect((await store.expire(p.planId, proof(p, 1_800_000_601n, 1n))).state).toBe('UNKNOWN')
    expect((await store.expire(p.planId, proof(p, 1_800_000_600n))).state).toBe('UNKNOWN')
    await store.cas(p.planId, ['UNKNOWN'], { state: 'PENDING_VERIFICATION' })
    expect((await store.expire(p.planId, proof(p, 1_800_000_601n))).state).toBe('EXPIRED')
    expect((await store.get(p.planId)).userOpHash).toBe(signed.userOpHash)
    await expect(store.cas(p.planId, ['EXPIRED'], { state: 'SIGNED' })).rejects.toThrow(
      'ILLEGAL_TRANSITION',
    )
  })

  it('never releases on wrong-chain, changed-nonce, finality failure, or a concurrent sponsor retry', async () => {
    const p = plan()
    await store.issue(p)
    await store.reserve(p.planId, p.planHash, operation(), 100n, 1_800_000_600n)
    await expect(
      store.expire(p.planId, { ...proof(p, 1_800_000_601n), chainId: 1 }),
    ).rejects.toThrow('INVALID_EXPIRY_PROOF')
    expect((await store.expire(p.planId, proof(p, 1_800_000_601n, 1n))).state).toBe('RESERVED')
    const sponsor = new Direct4337Sponsor(
      {
        ...reads(),
        expiryProof: async () => {
          throw new Error('FINALITY_UNAVAILABLE')
        },
      },
      store,
      config,
      async () => {
        throw new Error('unused')
      },
    )
    await expect(sponsor.expire(p.planId)).resolves.toMatchObject({ state: 'RESERVED' })
    expect((await store.get(p.planId)).state).toBe('RESERVED')
    const results = await Promise.allSettled([
      store.expire(p.planId, proof(p, 1_800_000_601n)),
      store.cas(p.planId, ['RESERVED'], {
        state: 'SPONSORED',
        paymasterData: '0x01',
        userOpHash: pin,
      }),
    ])
    expect(results.some((r) => r.status === 'fulfilled')).toBe(true)
    expect((await store.get(p.planId)).state).toBe('EXPIRED')
  })

  it('binds the four-call reset variant and refuses an allowance change after approval', async () => {
    const p = createDirect4337Plan({ ...plan(), currentErc20Allowance: 123n })
    expect(p.calls).toHaveLength(4)
    expect(p.calls.slice(1)).toEqual(plan().calls)
    const chain = {
      ...reads(),
      allowances: async () => ({
        erc20: 123n,
        amount: 0n,
        expiration: 0n,
        nonce: 7n,
      }),
    }
    await expect(assertDirect4337Ready(p, chain)).resolves.toBeUndefined()
    await expect(assertDirect4337Ready(p, reads())).rejects.toThrow('ERC20_ALLOWANCE_CHANGED')
    expect(() => assertDirect4337Plan({ ...p, calls: p.calls.slice(1) })).toThrow(
      'CANONICAL_PLAN_MISMATCH',
    )
  })

  it('enforces strict active-window and chain/address/codehash token allowlisting', async () => {
    const p = plan()
    expect(() =>
      createDirect4337Plan({
        ...p,
        permit2Expiration: p.expiresAt + p.minActiveWindow,
      }),
    ).toThrow('INVALID_EXPIRATION')
    expect(() => createDirect4337Plan({ ...p, minActiveWindow: 0n })).toThrow(
      'INVALID_READINESS_TERMS',
    )
    await expect(
      assertDirect4337Ready(p, {
        ...reads(),
        isTokenAllowed: async () => false,
      }),
    ).rejects.toThrow('TOKEN_NOT_ALLOWLISTED')
    const wrong = createDirect4337Plan({
      ...p,
      tokenCodeHash: keccak256('0x6001'),
    })
    await expect(assertDirect4337Ready(wrong, reads())).rejects.toThrow('CODE_HASH_MISMATCH')
  })
})

describe('legacy reservation migration', () => {
  it('can expire a legacy plan without inventing new canonical fields or discarding its budget', async () => {
    const { tokenCodeHash, currentErc20Allowance, minActiveWindow, ...terms } = plan()
    const legacy = createLegacyPlan(terms)
    const record = { plan: legacy, state: 'RESERVED', operation: operation() }
    const encoded = JSON.stringify(record, (_key, value: unknown) =>
      typeof value === 'bigint' ? { $uint: value.toString() } : value,
    )
    await pool.query(
      'INSERT INTO level3_direct_plans(plan_id,plan_hash,state,record) VALUES($1,$2,$3,$4)',
      [legacy.planId, legacy.planHash, record.state, encoded],
    )
    await pool.query(
      'INSERT INTO level3_direct_nonces(chain_id,account,nonce,plan_id) VALUES($1,$2,$3,$4)',
      [String(legacy.chainId), legacy.executionAccount.toLowerCase(), '0', legacy.planId],
    )
    const expired = await store.expire(legacy.planId, {
      chainId: legacy.chainId,
      account: legacy.executionAccount,
      entryPoint: legacy.binding.entryPoint,
      nonce: 0n,
      timestamp: legacy.expiresAt + 1n,
      blockHash: pin,
    })
    expect(expired.state).toBe('EXPIRED')
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('0')
  })
})

describe('revision 2 availability and diagnostics', () => {
  it('allows authorization and submission when finalized RPC is unavailable, retaining the reservation', async () => {
    const chain = {
      ...reads(),
      expiryProof: async () => {
        throw new Error('FINALITY_UNAVAILABLE')
      },
    }
    const sponsor = new Direct4337Sponsor(chain, store, config, (hash) =>
      sponsorKey.signMessage({ message: { raw: hash } }),
    )
    const adapter = new Direct4337Adapter(sponsor, {
      estimate: async () => operation(),
      submit: async (r) => r.userOpHash,
    })
    const result = await adapter.authorize(
      plan(),
      async () => true,
      (typed) => controller.signTypedData(typed),
    )
    expect(result.state).toBe('SUBMITTING')
    const before = (await pool.query('SELECT reserved FROM level3_direct_budget')).rows[0].reserved
    expect((await sponsor.expire(plan().planId)).state).toBe('SUBMITTING')
    expect(
      (await pool.query('SELECT COUNT(*) AS count FROM level3_direct_nonces')).rows[0].count,
    ).toBe('1')
    expect((await pool.query('SELECT reserved FROM level3_direct_budget')).rows[0].reserved).toBe(
      before,
    )
  })
  it('preserves symbolic business codes and rejects arbitrary exception text', () => {
    for (const code of [
      'PLAN_NOT_FOUND',
      'SPONSORSHIP_EXPIRED',
      'STATE_CONFLICT',
      'ILLEGAL_TRANSITION',
      'SPONSOR_GENERATION_NOT_READY',
      'ENTRYPOINT_UNSUPPORTED',
      'BUNDLER_UNAVAILABLE',
      'CANONICAL_PLAN_MISMATCH',
      'INVALID_SPONSOR_EXPIRY',
    ])
      expect(direct4337ErrorCode(new Error(code))).toBe(code)
    for (const message of [
      'signature=0x1234',
      'https://secret.example',
      'ABC\nSECRET',
      'a'.repeat(65),
      'AB',
    ])
      expect(direct4337ErrorCode(new Error(message))).toBe('INTERNAL_ERROR')
    expect(direct4337ErrorCode({ code: '23505' })).toBe('NONCE_RESERVATION_CONFLICT')
  })
})

describe('revision 3 operational diagnostics', () => {
  it('distinguishes explicit service failures from business refusals', () => {
    for (const code of [
      'BUNDLER_UNAVAILABLE',
      'SPONSOR_GENERATION_NOT_READY',
      'FINALITY_UNAVAILABLE',
    ])
      expect(direct4337ErrorStatus(code)).toBe(503)
    for (const code of [
      'PLAN_NOT_FOUND',
      'STATE_CONFLICT',
      'TOKEN_NOT_ALLOWLISTED',
      'ENTRYPOINT_UNSUPPORTED',
    ])
      expect(direct4337ErrorStatus(code)).toBe(409)
    expect(direct4337ErrorStatus('INVALID_REQUEST')).toBe(400)
    expect(direct4337ErrorStatus('INTERNAL_ERROR')).toBe(500)
  })
  it('identifies the deferred plan without logging the RPC exception', async () => {
    const p = plan()
    await store.issue(p)
    const sponsor = new Direct4337Sponsor(
      {
        ...reads(),
        expiryProof: async () => {
          throw new Error('https://secret.example/signature=0x1234')
        },
      },
      store,
      config,
      async () => {
        throw new Error('unused')
      },
    )
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      expect((await sponsor.expire(p.planId)).state).toBe('ISSUED')
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        JSON.stringify({
          event: 'level3-direct4337-expiry-deferred',
          code: 'EXPIRY_PROOF_UNAVAILABLE',
          planId: p.planId,
        }),
      )
    } finally {
      warn.mockRestore()
    }
  })
})
