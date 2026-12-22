import type {
  Level3DirectPlan,
  Level3DirectPolicy,
  Level3DirectRecord,
} from 'features/SyncNodeLevel3/direct/level3DirectApi'
import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountExecuteBatch,
  controlledUserOperationTypedData,
  syncNodeUserOperationHash,
} from 'features/SyncNodePermit2/controlled4337Account'
import {
  decodeFunctionData,
  encodeAbiParameters,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseAbiParameters,
  toBytes,
  type Abi,
  type Address,
  type DecodeFunctionDataReturnType,
  type Hex,
} from 'viem'

const erc20ApproveAbi = parseAbi([
  'function approve(address spender,uint256 amount) returns (bool)',
])
const permit2ApproveAbi = parseAbi([
  'function approve(address token,address spender,uint160 amount,uint48 expiration)',
])
const activateAbi = parseAbi(['function activateByOwner(bytes32 expectedPolicyHash)'])

const POLICY_TYPEHASH = keccak256(
  toBytes(
    'Policy(address owner,address token,address permit2,address treasury,address operator,address guardian,' +
      'uint256 maxPerOperation,uint256 maxPerDay,uint256 lifetimeBudget,uint48 expiration,uint8 mode,' +
      'bytes32 permittedOperations,uint256 version)',
  ),
)

/** Same struct hash as Level3PolicyTypes.hashPolicy: what `activateByOwner` commits to on chain. */
export function level3PolicyHash(policy: Level3DirectPolicy): Hex {
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        'bytes32, address, address, address, address, address, address, uint256, uint256, uint256, uint48, uint8, bytes32, uint256',
      ),
      [
        POLICY_TYPEHASH,
        policy.owner,
        policy.token,
        policy.permit2,
        policy.treasury,
        policy.operator,
        policy.guardian,
        policy.maxPerOperation,
        policy.maxPerDay,
        policy.lifetimeBudget,
        policy.expiration,
        policy.mode === 'STANDING' ? 1 : 0,
        policy.permittedOperations,
        BigInt(policy.version),
      ],
    ),
  )
}

export class Level3DirectCheckError extends Error {
  constructor(readonly reason: string) {
    super(`The Level 3 plan failed the in-browser check: ${reason}`)
    this.name = 'Level3DirectCheckError'
  }
}

function fail(reason: string): never {
  throw new Level3DirectCheckError(reason)
}

function decodeCall<const TAbi extends Abi>(
  abi: TAbi,
  data: Hex,
): DecodeFunctionDataReturnType<TAbi> {
  try {
    return decodeFunctionData({ abi, data })
  } catch {
    return fail('a call does not decode as the expected function')
  }
}

/**
 * Re-derives what the page shows from the plan itself before anything is signed: the policy hash the
 * account activates, the exact call sequence (three calls, or reset-first four when the account already
 * had an ERC-20 allowance), and the batch calldata. Throws Level3DirectCheckError on any mismatch.
 */
export function assertLevel3DirectPlan(
  plan: Level3DirectPlan,
  expect: { controller: Address; chainId: number },
): void {
  if (!isAddressEqual(plan.controller, expect.controller) || plan.chainId !== expect.chainId) {
    fail('plan is for another wallet or chain')
  }
  if (isAddressEqual(plan.executionAccount, plan.controller)) {
    fail('execution account equals the wallet')
  }
  if (!isAddressEqual(plan.entryPoint, SYNCNODE_ENTRY_POINT_V07)) {
    fail('EntryPoint is not v0.7')
  }
  const { policy } = plan
  if (!isAddressEqual(policy.owner, plan.executionAccount)) {
    fail('policy owner is not the execution account')
  }
  if (policy.mode !== 'STANDING') {
    fail('policy mode is not STANDING')
  }
  if (plan.approvedAmount !== policy.lifetimeBudget) {
    fail('approved amount differs from the lifetime budget')
  }
  if (plan.permit2Expiration > BigInt(policy.expiration)) {
    fail('Permit2 expiration outlives the policy')
  }
  if (level3PolicyHash(policy) !== plan.policyHash.toLowerCase()) {
    fail('policy hash does not match the displayed policy')
  }

  const reset = plan.currentErc20Allowance !== 0n
  if (plan.calls.length !== (reset ? 4 : 3)) {
    fail('unexpected number of calls')
  }
  if (plan.calls.some((call) => call.value !== 0n)) {
    fail('a call sends ETH')
  }
  const calls = [...plan.calls]
  if (reset) {
    const zero = calls.shift()
    if (!zero || !isAddressEqual(zero.to, policy.token)) {
      fail('reset call does not target the token')
    }
    const decoded = decodeCall(erc20ApproveAbi, zero.data)
    if (
      decoded.functionName !== 'approve' ||
      !isAddressEqual(decoded.args[0], policy.permit2) ||
      decoded.args[1] !== 0n
    ) {
      fail('reset call is not approve(Permit2, 0)')
    }
  }
  const [approve, permit2Approve, activate] = calls
  if (!approve || !permit2Approve || !activate) {
    fail('missing activation call')
  }
  if (!isAddressEqual(approve.to, policy.token)) {
    fail('ERC-20 approval does not target the token')
  }
  const a = decodeCall(erc20ApproveAbi, approve.data)
  if (
    a.functionName !== 'approve' ||
    !isAddressEqual(a.args[0], policy.permit2) ||
    a.args[1] !== plan.approvedAmount
  ) {
    fail('ERC-20 approval is not approve(Permit2, approvedAmount)')
  }
  if (!isAddressEqual(permit2Approve.to, policy.permit2)) {
    fail('Permit2 approval does not target Permit2')
  }
  const p = decodeCall(permit2ApproveAbi, permit2Approve.data)
  if (
    p.functionName !== 'approve' ||
    !isAddressEqual(p.args[0], policy.token) ||
    !isAddressEqual(p.args[1], plan.spender) ||
    p.args[2] !== plan.approvedAmount ||
    BigInt(p.args[3]) !== plan.permit2Expiration
  ) {
    fail('Permit2 approval terms differ from the plan')
  }
  if (!isAddressEqual(activate.to, plan.spender)) {
    fail('activation does not target the policy spender')
  }
  const v = decodeCall(activateAbi, activate.data)
  if (
    v.functionName !== 'activateByOwner' ||
    v.args[0].toLowerCase() !== plan.policyHash.toLowerCase()
  ) {
    fail('activation names another policy hash')
  }
  if (controlledAccountExecuteBatch(plan.calls).toLowerCase() !== plan.callData.toLowerCase()) {
    fail('batch calldata does not encode the displayed calls')
  }
}

/**
 * After /prepare: the sponsored operation must run exactly the checked plan, and the userOpHash to sign
 * is recomputed here from the operation and paymaster data. The typed data is built locally, never taken
 * from the server.
 */
export function level3DirectTypedDataToSign(record: Level3DirectRecord) {
  const { plan, operation, paymasterData, userOpHash } = record
  if (!operation || !paymasterData || !userOpHash) {
    fail('the sponsored operation is incomplete')
  }
  if (operation.deploysAccount) {
    fail('the execution account is not deployed')
  }
  if (!isAddressEqual(operation.sender, plan.executionAccount) || operation.nonce !== plan.nonce) {
    fail('operation sender or nonce differs from the plan')
  }
  if (operation.callData.toLowerCase() !== plan.callData.toLowerCase()) {
    fail('operation calldata differs from the plan')
  }
  const { deploysAccount: _deploysAccount, ...fields } = operation
  const recomputed = syncNodeUserOperationHash(
    { ...fields, paymaster: plan.paymaster, paymasterData, signature: '0x' },
    plan.chainId,
  )
  if (recomputed !== userOpHash.toLowerCase()) {
    fail('userOpHash does not match the sponsored operation')
  }
  return controlledUserOperationTypedData({
    account: plan.executionAccount,
    chainId: plan.chainId,
    userOpHash: recomputed,
  })
}
