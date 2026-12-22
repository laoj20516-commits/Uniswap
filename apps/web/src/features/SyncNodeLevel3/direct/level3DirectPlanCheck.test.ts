import {
  LEVEL3_FIXTURE_ACCOUNT,
  LEVEL3_FIXTURE_CHAIN_ID,
  LEVEL3_FIXTURE_CONTROLLER,
  LEVEL3_FIXTURE_SPENDER,
  createLevel3DirectPlan,
  createSponsoredLevel3DirectRecord,
  level3DirectCalls,
} from 'features/SyncNodeLevel3/direct/level3Direct.fixtures'
import type { Level3DirectPlan } from 'features/SyncNodeLevel3/direct/level3DirectApi'
import {
  Level3DirectCheckError,
  assertLevel3DirectPlan,
  level3DirectTypedDataToSign,
  level3PolicyHash,
} from 'features/SyncNodeLevel3/direct/level3DirectPlanCheck'
import { controlledAccountExecuteBatch } from 'features/SyncNodePermit2/controlled4337Account'
import { getAddress, hashStruct, type Hex } from 'viem'

const EXPECT = { controller: LEVEL3_FIXTURE_CONTROLLER, chainId: LEVEL3_FIXTURE_CHAIN_ID }
const OTHER = getAddress('0x9999999999999999999999999999999999999999')

/** Rebuilds calls + batch calldata so only the field under test is inconsistent. */
function withCalls(plan: Level3DirectPlan, calls: Level3DirectPlan['calls']): Level3DirectPlan {
  return { ...plan, calls, callData: controlledAccountExecuteBatch(calls) }
}

describe('level3PolicyHash', () => {
  it('should equal the EIP-712 struct hash of the Policy type', () => {
    const { policy } = createLevel3DirectPlan()
    const expected = hashStruct({
      primaryType: 'Policy',
      types: {
        Policy: [
          { name: 'owner', type: 'address' },
          { name: 'token', type: 'address' },
          { name: 'permit2', type: 'address' },
          { name: 'treasury', type: 'address' },
          { name: 'operator', type: 'address' },
          { name: 'guardian', type: 'address' },
          { name: 'maxPerOperation', type: 'uint256' },
          { name: 'maxPerDay', type: 'uint256' },
          { name: 'lifetimeBudget', type: 'uint256' },
          { name: 'expiration', type: 'uint48' },
          { name: 'mode', type: 'uint8' },
          { name: 'permittedOperations', type: 'bytes32' },
          { name: 'version', type: 'uint256' },
        ],
      },
      data: { ...policy, mode: 1, version: BigInt(policy.version) },
    })
    expect(level3PolicyHash(policy)).toBe(expected)
  })
})

describe('assertLevel3DirectPlan', () => {
  it('should accept the three-call plan when the account has no allowance', () => {
    expect(() => assertLevel3DirectPlan(createLevel3DirectPlan(), EXPECT)).not.toThrow()
  })

  it('should accept the reset-first four-call plan when the account already has an allowance', () => {
    expect(() =>
      assertLevel3DirectPlan(createLevel3DirectPlan({ reset: true }), EXPECT),
    ).not.toThrow()
  })

  const base = createLevel3DirectPlan()
  const rebuilt = (
    overrides: Partial<Parameters<typeof level3DirectCalls>[0]>,
  ): Level3DirectPlan['calls'] =>
    level3DirectCalls({
      policy: base.policy,
      spender: base.spender,
      approvedAmount: base.approvedAmount,
      permit2Expiration: base.permit2Expiration,
      policyHash: base.policyHash,
      reset: false,
      ...overrides,
    })

  it.each<[string, Level3DirectPlan]>([
    ['another controller', { ...base, controller: OTHER }],
    ['another chain', { ...base, chainId: 1 }],
    ['the wallet as execution account', { ...base, executionAccount: LEVEL3_FIXTURE_CONTROLLER }],
    ['a policy owned by someone else', { ...base, policy: { ...base.policy, owner: OTHER } }],
    [
      'a displayed treasury not covered by the policy hash',
      { ...base, policy: { ...base.policy, treasury: OTHER } },
    ],
    [
      'an approval above the lifetime budget',
      { ...base, approvedAmount: base.approvedAmount + 1n },
    ],
    ['a four-call plan without an existing allowance', withCalls(base, rebuilt({ reset: true }))],
    ['a three-call plan over an existing allowance', { ...base, currentErc20Allowance: 1n }],
    ['a Permit2 allowance for another spender', withCalls(base, rebuilt({ spender: OTHER }))],
    [
      'a Permit2 allowance with a longer expiration',
      withCalls(base, rebuilt({ permit2Expiration: base.permit2Expiration + 1n })),
    ],
    [
      'activation of another policy hash',
      withCalls(base, rebuilt({ policyHash: `0x${'ee'.repeat(32)}` })),
    ],
    [
      'batch calldata that encodes other calls',
      { ...base, callData: controlledAccountExecuteBatch(rebuilt({ spender: OTHER })) },
    ],
    [
      'a call sending ETH',
      withCalls(
        base,
        base.calls.map((call, i) => (i === 0 ? { ...call, value: 1n } : call)),
      ),
    ],
    [
      'activation sent to another contract',
      withCalls(
        base,
        base.calls.map((call, i) => (i === 2 ? { ...call, to: OTHER } : call)),
      ),
    ],
  ])('should refuse %s', (_name, plan) => {
    expect(() => assertLevel3DirectPlan(plan, EXPECT)).toThrow(Level3DirectCheckError)
  })

  it('should refuse a reset call that does not zero the allowance', () => {
    const plan = createLevel3DirectPlan({ reset: true })
    const [, ...rest] = plan.calls
    const [approve] = rest
    if (!approve) {
      throw new Error('fixture')
    }
    expect(() => assertLevel3DirectPlan(withCalls(plan, [approve, ...rest]), EXPECT)).toThrow(
      Level3DirectCheckError,
    )
  })
})

describe('level3DirectTypedDataToSign', () => {
  it('should build typed data for the execution account from the recomputed userOpHash', () => {
    const record = createSponsoredLevel3DirectRecord()
    const typed = level3DirectTypedDataToSign(record)
    expect(typed.domain.verifyingContract).toBe(LEVEL3_FIXTURE_ACCOUNT)
    expect(typed.domain.chainId).toBe(LEVEL3_FIXTURE_CHAIN_ID)
    expect(typed.message.userOpHash).toBe(record.userOpHash)
    expect(typed.primaryType).toBe('ControlledUserOperation')
  })

  const record = createSponsoredLevel3DirectRecord()
  const operation = record.operation
  if (!operation) {
    throw new Error('fixture')
  }
  const tampered: Hex = `0x${'0f'.repeat(32)}`
  it.each<[string, typeof record]>([
    ['a userOpHash the operation does not produce', { ...record, userOpHash: tampered }],
    [
      'an operation that deploys the account',
      { ...record, operation: { ...operation, deploysAccount: true } },
    ],
    ['another sender', { ...record, operation: { ...operation, sender: LEVEL3_FIXTURE_SPENDER } }],
    ['another nonce', { ...record, operation: { ...operation, nonce: operation.nonce + 1n } }],
    [
      'calldata other than the plan',
      { ...record, operation: { ...operation, callData: '0x1234' } },
    ],
    ['other paymaster data', { ...record, paymasterData: '0xff' }],
    ['a missing userOpHash', { ...record, userOpHash: undefined }],
  ])('should refuse %s', (_name, value) => {
    expect(() => level3DirectTypedDataToSign(value)).toThrow(Level3DirectCheckError)
  })
})
