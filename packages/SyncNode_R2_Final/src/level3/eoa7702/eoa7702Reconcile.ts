import { concat, decodeEventLog, decodeFunctionData, getAddress, hexToBigInt, isAddressEqual, parseAbi, type Address, type Hex } from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { recoverAuthorizationAddress } from 'viem/utils'
import { packedUserOperationHash, sponsoredUserOperationHash } from '../../sponsored/executionEvidence.js'
import { packUint128Pair } from '../../sponsored/userOperation.js'
import { delegationDesignator, implementationCodeMatches } from './ambireAccount7702.js'
import type { Eoa7702Authorization } from './authorization.js'
import { assertEoa7702Plan, type Eoa7702Plan } from './eoa7702Plan.js'
import type { Eoa7702Record } from './eoa7702Store.js'

const activatedAbi = parseAbi([
  'event Activated(address indexed owner, bytes32 indexed policyHash, uint48 permit2Expiration)',
])

export interface Eoa7702SignedAuthorization {
  address: Address
  chainId: number
  nonce: number
  r: Hex
  s: Hex
  yParity: number
}

/** State read at one block; the same block as the receipt when used for confirmation. */
export interface Eoa7702Snapshot {
  blockHash: Hex
  delegation: {
    /** `eth_getCode(owner)`. */
    code: Hex | undefined
    /** Runtime code of the configured delegate implementation. */
    implementationCode: Hex | undefined
    eoaNonce: number
    entryPointNonce: bigint
  }
  business: {
    erc20Allowance: bigint
    permit2Amount: bigint
    permit2Expiration: bigint
    permit2Nonce: bigint
    activated: boolean
    paused: boolean
    revoked: boolean
    policyHash: Hex
    policyOwner: Address
    spentLifetime: bigint
  }
}

export interface Eoa7702ReceiptEvidence {
  chainId: number
  blockHash: Hex
  status: 'success' | 'reverted'
  confirmations: bigint
  transaction: {
    to: Address | null
    input: Hex
    type: string
    authorizationList?: readonly Eoa7702SignedAuthorization[]
  }
  logs: readonly { address: Address; topics: readonly Hex[]; data: Hex }[]
  snapshot: Eoa7702Snapshot
}

function fail(code: string): never {
  throw new Error(code)
}

/** RPCs return r and s as minimal quantities (leading zeros dropped); the store keeps 32-byte words. */
function sameTuple(left: Eoa7702SignedAuthorization, right: Eoa7702Authorization): boolean {
  return (
    isAddressEqual(left.address, right.address) &&
    left.chainId === right.chainId &&
    left.nonce === right.nonce &&
    hexToBigInt(left.r) === hexToBigInt(right.r) &&
    hexToBigInt(left.s) === hexToBigInt(right.s) &&
    left.yParity === right.yParity
  )
}

async function signerOf(tuple: Eoa7702SignedAuthorization): Promise<Address | null> {
  try {
    return await recoverAuthorizationAddress({
      authorization: { ...tuple, yParity: tuple.yParity },
    })
  } catch {
    return null
  }
}

/**
 * The bundle must carry the persisted tuple when the EOA was undelegated at reservation, and no
 * other tuple signed by the EOA (which could point it elsewhere in the same transaction). Tuples of
 * other accounts batched by the bundler are ignored.
 */
async function assertAuthorizations(record: Eoa7702Record, list: readonly Eoa7702SignedAuthorization[]): Promise<void> {
  const owner = record.plan.owner
  const persisted = record.authorization
  let carried = 0
  for (const tuple of list) {
    if (persisted !== undefined && sameTuple(tuple, persisted)) {
      carried += 1
      continue
    }
    const signer = await signerOf(tuple)
    if (signer !== null && isAddressEqual(signer, owner)) fail('FOREIGN_OWNER_AUTHORIZATION')
  }
  if (record.delegationAtReserve === 'UNDELEGATED' && carried !== 1) fail('AUTHORIZATION_NOT_CARRIED')
  if (record.delegationAtReserve === 'AMBIRE_DELEGATED' && carried !== 0) fail('UNEXPECTED_REDELEGATION')
}

function assertBundle(record: Eoa7702Record, plan: Eoa7702Plan, transaction: Eoa7702ReceiptEvidence['transaction']): void {
  const operation = record.operation
  if (operation === undefined || record.paymasterData === undefined || record.userOpHash === undefined) fail('SPONSORSHIP_MISSING')
  if (transaction.to === null || !isAddressEqual(transaction.to, plan.binding.entryPoint)) fail('NOT_ENTRYPOINT_CALL')
  let decoded
  try {
    decoded = decodeFunctionData({ abi: entryPoint07Abi, data: transaction.input })
  } catch {
    fail('NOT_ENTRYPOINT_CALL')
  }
  if (decoded.functionName !== 'handleOps') fail('NOT_HANDLE_OPS')
  const [ops] = decoded.args
  const matching = ops.filter((op) => isAddressEqual(op.sender, plan.owner) && op.nonce === operation.nonce)
  const [op] = matching
  if (matching.length !== 1 || op === undefined) fail('OPERATION_NOT_IN_BUNDLE')
  const expectedPaymasterAndData = concat([
    getAddress(plan.binding.paymaster),
    packUint128Pair(operation.paymasterVerificationGasLimit, operation.paymasterPostOpGasLimit),
    record.paymasterData,
  ])
  if (
    op.initCode !== '0x' ||
    op.callData.toLowerCase() !== plan.callData.toLowerCase() ||
    op.callData.toLowerCase() !== operation.callData.toLowerCase() ||
    op.accountGasLimits.toLowerCase() !== packUint128Pair(operation.verificationGasLimit, operation.callGasLimit).toLowerCase() ||
    op.gasFees.toLowerCase() !== packUint128Pair(operation.maxPriorityFeePerGas, operation.maxFeePerGas).toLowerCase() ||
    op.preVerificationGas !== operation.preVerificationGas ||
    op.paymasterAndData.toLowerCase() !== expectedPaymasterAndData.toLowerCase()
  )
    fail('PERSISTED_OPERATION_CHANGED')
  const persistedHash = sponsoredUserOperationHash({
    op: operation,
    paymaster: plan.binding.paymaster,
    paymasterData: record.paymasterData,
    entryPoint: plan.binding.entryPoint,
    chainId: plan.chainId,
  })
  if (
    persistedHash !== record.userOpHash.toLowerCase() ||
    packedUserOperationHash(op, plan.binding.entryPoint, plan.chainId) !== record.userOpHash.toLowerCase()
  )
    fail('USER_OPERATION_HASH_MISMATCH')
}

/**
 * `UserOperationEvent.success` alone never confirms. Confirmation needs a final successful receipt,
 * the persisted operation in the bundle, the persisted 7702 tuple (first upgrade), exactly one
 * matching event and one Activated event, and a same-block readback of delegation and both allowances.
 */
export async function verifyEoa7702Receipt(
  record: Eoa7702Record,
  evidence: Eoa7702ReceiptEvidence,
  confirmations: bigint,
): Promise<'CONFIRMED' | 'REVERTED'> {
  const plan = record.plan
  assertEoa7702Plan(plan)
  if (
    evidence.chainId !== plan.chainId ||
    confirmations <= 0n ||
    evidence.confirmations < confirmations ||
    evidence.status !== 'success' ||
    evidence.snapshot.blockHash.toLowerCase() !== evidence.blockHash.toLowerCase()
  )
    fail('RECEIPT_NOT_FINAL')
  assertBundle(record, plan, evidence.transaction)
  await assertAuthorizations(record, evidence.transaction.authorizationList ?? [])
  if (record.delegationAtReserve === 'UNDELEGATED' && evidence.transaction.type !== 'eip7702') fail('AUTHORIZATION_NOT_CARRIED')

  const events = evidence.logs
    .filter((log) => isAddressEqual(log.address, plan.binding.entryPoint))
    .flatMap((log) => {
      const [first, ...rest] = log.topics
      if (first === undefined) return []
      try {
        const event = decodeEventLog({ abi: entryPoint07Abi, eventName: 'UserOperationEvent', data: log.data, topics: [first, ...rest] })
        return event.args.userOpHash.toLowerCase() === record.userOpHash?.toLowerCase() ? [event.args] : []
      } catch {
        return []
      }
    })
  const [event] = events
  if (events.length !== 1 || event === undefined) fail('USER_OPERATION_EVENT_MISSING')
  if (
    !isAddressEqual(event.sender, plan.owner) ||
    !isAddressEqual(event.paymaster, plan.binding.paymaster) ||
    event.nonce !== record.operation?.nonce
  )
    fail('USER_OPERATION_EVENT_MISMATCH')

  const { delegation, business } = evidence.snapshot
  // Delegation persists even when the batch reverts; it is checked for both outcomes.
  if (
    delegation.code?.toLowerCase() !== delegationDesignator(plan.binding.delegateImplementation).toLowerCase() ||
    !implementationCodeMatches(delegation.implementationCode, plan.binding.delegateCodeHash)
  )
    fail('DELEGATION_READBACK_MISMATCH')
  if (!event.success) return 'REVERTED'

  const activations = evidence.logs
    .filter((log) => isAddressEqual(log.address, plan.spender))
    .flatMap((log) => {
      const [first, ...rest] = log.topics
      if (first === undefined) return []
      try {
        return [decodeEventLog({ abi: activatedAbi, data: log.data, topics: [first, ...rest] }).args]
      } catch {
        return []
      }
    })
  const [activation] = activations
  if (
    activations.length !== 1 ||
    activation === undefined ||
    activation.policyHash.toLowerCase() !== plan.policyHash.toLowerCase() ||
    !isAddressEqual(activation.owner, plan.owner) ||
    BigInt(activation.permit2Expiration) !== plan.permit2Expiration
  )
    fail('ACTIVATION_EVENT_MISMATCH')
  if (
    !business.activated ||
    business.paused ||
    business.revoked ||
    business.policyHash.toLowerCase() !== plan.policyHash.toLowerCase() ||
    !isAddressEqual(business.policyOwner, plan.owner) ||
    business.spentLifetime !== 0n ||
    business.erc20Allowance !== plan.approvedAmount ||
    business.permit2Amount !== plan.approvedAmount ||
    business.permit2Expiration !== plan.permit2Expiration ||
    business.permit2Nonce !== plan.permit2Nonce
  )
    fail('BUSINESS_READBACK_MISMATCH')
  return 'CONFIRMED'
}
