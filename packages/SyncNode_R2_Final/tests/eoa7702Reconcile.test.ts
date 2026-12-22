import {
  concat,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  getAddress,
  hexToBigInt,
  keccak256,
  parseAbi,
  parseAbiParameters,
  toHex,
  type Address,
  type Hex,
} from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { describe, expect, it } from 'vitest'
import { delegationDesignator } from '../src/level3/eoa7702/ambireAccount7702.js'
import type { Eoa7702Plan } from '../src/level3/eoa7702/eoa7702Plan.js'
import {
  verifyEoa7702Receipt,
  type Eoa7702ReceiptEvidence,
  type Eoa7702SignedAuthorization,
} from '../src/level3/eoa7702/eoa7702Reconcile.js'
import type { Eoa7702Record } from '../src/level3/eoa7702/eoa7702Store.js'
import { sponsoredUserOperationHash } from '../src/sponsored/executionEvidence.js'
import { packUint128Pair } from '../src/sponsored/userOperation.js'
import { SEPOLIA, eoa7702Operation, eoa7702Plan, eoa7702Terms } from './eoa7702Fixtures.js'

const owner = privateKeyToAccount(generatePrivateKey())
const stranger = privateKeyToAccount(generatePrivateKey())
const IMPLEMENTATION_CODE: Hex = '0x6080604052348015600f57600080fd5b50'
const BLOCK: Hex = `0x${'b1'.repeat(32)}`
const BENEFICIARY = getAddress('0x3333333333333333333333333333333333333333')
const METAMASK_DELEGATOR = getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B')
const activatedAbi = parseAbi(['event Activated(address indexed owner, bytes32 indexed policyHash, uint48 permit2Expiration)'])

function plan(): Eoa7702Plan {
  const base = eoa7702Terms()
  return eoa7702Plan({
    owner: owner.address,
    policy: { ...base.policy, owner: owner.address },
    binding: { ...base.binding, delegateCodeHash: keccak256(IMPLEMENTATION_CODE) },
  })
}

async function signedTuple(signer = owner, address?: Address, nonce = 0): Promise<Eoa7702SignedAuthorization> {
  const signed = await signer.signAuthorization({ address: address ?? plan().binding.delegateImplementation, chainId: SEPOLIA, nonce })
  return { address: signed.address, chainId: signed.chainId, nonce: signed.nonce, r: signed.r, s: signed.s, yParity: signed.yParity ?? 0 }
}

async function sponsoredRecord(): Promise<Eoa7702Record> {
  const p = plan()
  const operation = eoa7702Operation(p)
  const paymasterData: Hex = `0x${'00'.repeat(64)}${'ee'.repeat(65)}`
  const tuple = await signedTuple()
  return {
    plan: p,
    state: 'SPONSORED',
    planTokenHash: keccak256(toHex('token')),
    sessionBinding: keccak256(toHex('session')),
    operation,
    delegationAtReserve: 'UNDELEGATED',
    authorization: { ...tuple, yParity: tuple.yParity === 1 ? 1 : 0 },
    validUntil: p.createdAt + 600n,
    paymasterData,
    userOpHash: sponsoredUserOperationHash({ op: operation, paymaster: p.binding.paymaster, paymasterData, entryPoint: p.binding.entryPoint, chainId: SEPOLIA }),
  }
}

function bundleInput(record: Eoa7702Record, callData?: Hex): Hex {
  const op = record.operation
  if (op === undefined || record.paymasterData === undefined) throw new Error('fixture')
  return encodeFunctionData({
    abi: entryPoint07Abi,
    functionName: 'handleOps',
    args: [
      [
        {
          sender: op.sender,
          nonce: op.nonce,
          initCode: '0x',
          callData: callData ?? op.callData,
          accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
          preVerificationGas: op.preVerificationGas,
          gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
          paymasterAndData: concat([record.plan.binding.paymaster, packUint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit), record.paymasterData]),
          signature: `0x${'00'.repeat(66)}`,
        },
      ],
      BENEFICIARY,
    ],
  })
}

function userOperationEvent(record: Eoa7702Record, success: boolean, paymaster?: Address) {
  const p = record.plan
  return {
    address: p.binding.entryPoint,
    topics: encodeEventTopics({
      abi: entryPoint07Abi,
      eventName: 'UserOperationEvent',
      args: { userOpHash: record.userOpHash, sender: p.owner, paymaster: paymaster ?? p.binding.paymaster },
    }) as Hex[],
    data: encodeAbiParameters(parseAbiParameters('uint256, bool, uint256, uint256'), [record.operation?.nonce ?? 0n, success, 10n ** 14n, 200_000n]),
  }
}

function activatedEvent(p: Eoa7702Plan) {
  return {
    address: p.spender,
    topics: encodeEventTopics({ abi: activatedAbi, eventName: 'Activated', args: { owner: p.owner, policyHash: p.policyHash } }) as Hex[],
    data: encodeAbiParameters(parseAbiParameters('uint48'), [Number(p.permit2Expiration)]),
  }
}

async function evidence(record: Eoa7702Record, change: (e: Eoa7702ReceiptEvidence) => Eoa7702ReceiptEvidence = (e) => e) {
  const p = record.plan
  const base: Eoa7702ReceiptEvidence = {
    chainId: SEPOLIA,
    blockHash: BLOCK,
    status: 'success',
    confirmations: 3n,
    transaction: { to: p.binding.entryPoint, input: bundleInput(record), type: 'eip7702', authorizationList: [await signedTuple()] },
    logs: [userOperationEvent(record, true), activatedEvent(p)],
    snapshot: {
      blockHash: BLOCK,
      delegation: { code: delegationDesignator(p.binding.delegateImplementation), implementationCode: IMPLEMENTATION_CODE, eoaNonce: 1, entryPointNonce: 1n },
      business: {
        erc20Allowance: p.approvedAmount,
        permit2Amount: p.approvedAmount,
        permit2Expiration: p.permit2Expiration,
        permit2Nonce: p.permit2Nonce,
        activated: true,
        paused: false,
        revoked: false,
        policyHash: p.policyHash,
        policyOwner: p.owner,
        spentLifetime: 0n,
      },
    },
  }
  return change(base)
}

const withBusiness = (patch: Partial<Eoa7702ReceiptEvidence['snapshot']['business']>) => (e: Eoa7702ReceiptEvidence): Eoa7702ReceiptEvidence => ({
  ...e,
  snapshot: { ...e.snapshot, business: { ...e.snapshot.business, ...patch } },
})

describe('verifyEoa7702Receipt', () => {
  it('confirms a first upgrade that activated the Policy with both allowances and the delegation read back', async () => {
    const record = await sponsoredRecord()
    expect(await verifyEoa7702Receipt(record, await evidence(record), 2n)).toBe('CONFIRMED')
  })

  it('ignores authorizations of other accounts batched in the same bundle', async () => {
    const record = await sponsoredRecord()
    const strangerTuple = await signedTuple(stranger)
    const e = await evidence(record, (x) => ({ ...x, transaction: { ...x.transaction, authorizationList: [strangerTuple, ...(x.transaction.authorizationList ?? [])] } }))
    expect(await verifyEoa7702Receipt(record, e, 2n)).toBe('CONFIRMED')
  })

  it.each<[string, Partial<Eoa7702ReceiptEvidence['snapshot']['business']>]>([
    ['an ERC-20 allowance other than the approved amount', { erc20Allowance: 1n }],
    ['a Permit2 allowance other than the approved amount', { permit2Amount: 1n }],
    ['a Policy that is not active', { activated: false }],
    ['a Policy owned by someone else', { policyOwner: stranger.address }],
    ['a paused Policy', { paused: true }],
  ])('does not confirm a successful event with %s', async (_name, patch) => {
    const record = await sponsoredRecord()
    await expect(verifyEoa7702Receipt(record, await evidence(record, withBusiness(patch)), 2n)).rejects.toThrow('BUSINESS_READBACK_MISMATCH')
  })

  it('does not confirm without exactly one Activated event', async () => {
    const record = await sponsoredRecord()
    const e = await evidence(record, (x) => ({ ...x, logs: [userOperationEvent(record, true)] }))
    await expect(verifyEoa7702Receipt(record, e, 2n)).rejects.toThrow('ACTIVATION_EVENT_MISMATCH')
  })

  it.each<[string, (e: Eoa7702ReceiptEvidence) => Eoa7702ReceiptEvidence]>([
    ['a readback from another block', (e) => ({ ...e, snapshot: { ...e.snapshot, blockHash: `0x${'c2'.repeat(32)}` } })],
    ['too few confirmations', (e) => ({ ...e, confirmations: 1n })],
    ['a failed transaction', (e) => ({ ...e, status: 'reverted' })],
  ])('refuses %s as not final', async (_name, change) => {
    const record = await sponsoredRecord()
    await expect(verifyEoa7702Receipt(record, await evidence(record, change), 2n)).rejects.toThrow('RECEIPT_NOT_FINAL')
  })

  it('refuses a first upgrade whose bundle does not carry the persisted authorization', async () => {
    const record = await sponsoredRecord()
    const e = await evidence(record, (x) => ({ ...x, transaction: { ...x.transaction, authorizationList: [] } }))
    await expect(verifyEoa7702Receipt(record, e, 2n)).rejects.toThrow('AUTHORIZATION_NOT_CARRIED')
  })

  it('matches the persisted tuple when the RPC returns r and s without leading zeros', async () => {
    let tuple = await signedTuple()
    for (let nonce = 1; !tuple.r.startsWith('0x0') && nonce < 1024; nonce++) tuple = await signedTuple(owner, undefined, nonce)
    expect(tuple.r.startsWith('0x0')).toBe(true)
    const record = { ...(await sponsoredRecord()), authorization: { ...tuple, yParity: tuple.yParity === 1 ? 1 : 0 } } satisfies Eoa7702Record
    const minimal = { ...tuple, r: toHex(hexToBigInt(tuple.r)), s: toHex(hexToBigInt(tuple.s)) }
    expect(minimal.r.length).toBeLessThan(66)
    const e = await evidence(record, (x) => ({ ...x, transaction: { ...x.transaction, authorizationList: [minimal] } }))
    expect(await verifyEoa7702Receipt(record, e, 2n)).toBe('CONFIRMED')
  })

  it('refuses a bundle with another authorization signed by the owner', async () => {
    const record = await sponsoredRecord()
    const other = await signedTuple(owner, METAMASK_DELEGATOR)
    const e = await evidence(record, (x) => ({ ...x, transaction: { ...x.transaction, authorizationList: [...(x.transaction.authorizationList ?? []), other] } }))
    await expect(verifyEoa7702Receipt(record, e, 2n)).rejects.toThrow('FOREIGN_OWNER_AUTHORIZATION')
  })

  it('refuses a bundle whose operation is not the persisted one', async () => {
    const record = await sponsoredRecord()
    const e = await evidence(record, (x) => ({ ...x, transaction: { ...x.transaction, input: bundleInput(record, concat([record.plan.callData, '0x00'])) } }))
    await expect(verifyEoa7702Receipt(record, e, 2n)).rejects.toThrow('PERSISTED_OPERATION_CHANGED')
  })

  it('refuses an event paid by another paymaster', async () => {
    const record = await sponsoredRecord()
    const e = await evidence(record, (x) => ({ ...x, logs: [userOperationEvent(record, true, stranger.address), activatedEvent(record.plan)] }))
    await expect(verifyEoa7702Receipt(record, e, 2n)).rejects.toThrow('USER_OPERATION_EVENT_MISMATCH')
  })

  it('reports a reverted batch as REVERTED while requiring the first-upgrade delegation to remain', async () => {
    const record = await sponsoredRecord()
    const unchanged = withBusiness({ erc20Allowance: 0n, permit2Amount: 0n, permit2Expiration: 0n, activated: false })
    const e = await evidence(record, (x) => unchanged({ ...x, logs: [userOperationEvent(record, false)] }))
    expect(await verifyEoa7702Receipt(record, e, 2n)).toBe('REVERTED')
    const undelegated = await evidence(record, (x) => ({
      ...unchanged({ ...x, logs: [userOperationEvent(record, false)] }),
      snapshot: { ...x.snapshot, delegation: { ...x.snapshot.delegation, code: '0x' } },
    }))
    await expect(verifyEoa7702Receipt(record, undelegated, 2n)).rejects.toThrow('DELEGATION_READBACK_MISMATCH')
  })
})
