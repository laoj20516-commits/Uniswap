import { erc20Abi, getAddress, isAddress, isAddressEqual, keccak256, parseAbi, type Address, type Hex, type PublicClient } from 'viem'
import type { Eoa7702RegistryEntry, PostgresEoa7702Registry } from './eoa7702Registry.js'

const spenderAbi = parseAbi([
  'function POLICY_HASH() view returns (bytes32)',
  'function activated() view returns (bool)',
  'function paused() view returns (bool)',
  'function revoked() view returns (bool)',
  'function spentLifetime() view returns (uint256)',
])
const permit2Abi = parseAbi(['function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)'])

/** One registry row to retire, named exactly; the successor is the ACTIVE row that stays in use. */
export interface Eoa7702RetireTarget {
  chainId: number
  owner: Address
  spender: Address
  policyVersion: number
  successorSpender: Address
}

function parseAddressArg(value: unknown, field: string): Address {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value) || !isAddress(value, { strict: true }))
    throw new Error(`RETIRE_INPUT_INVALID:${field}`)
  return getAddress(value)
}

function parsePositiveIntArg(value: unknown, field: string): number {
  const text = typeof value === 'number' ? String(value) : value
  if (typeof text !== 'string' || !/^[1-9]\d{0,9}$/.test(text)) throw new Error(`RETIRE_INPUT_INVALID:${field}`)
  const parsed = Number(text)
  if (!Number.isSafeInteger(parsed)) throw new Error(`RETIRE_INPUT_INVALID:${field}`)
  return parsed
}

/** CLI / caller input: decimal ids (string or number alike) and full, checksum-valid addresses. */
export function parseEoa7702RetireTarget(raw: {
  chainId: unknown
  owner: unknown
  spender: unknown
  policyVersion: unknown
  successorSpender: unknown
}): Eoa7702RetireTarget {
  const target = {
    chainId: parsePositiveIntArg(raw.chainId, 'chainId'),
    owner: parseAddressArg(raw.owner, 'owner'),
    spender: parseAddressArg(raw.spender, 'spender'),
    policyVersion: parsePositiveIntArg(raw.policyVersion, 'policyVersion'),
    successorSpender: parseAddressArg(raw.successorSpender, 'successorSpender'),
  }
  if (isAddressEqual(target.spender, target.successorSpender)) throw new Error('RETIRE_INPUT_INVALID:successorSpender')
  return target
}

export interface Eoa7702RetireSpenderState {
  policyHash: Hex
  activated: boolean
  paused: boolean
  revoked: boolean
  spentLifetime: bigint
}

/** Every read except `chainId` and `finalizedBlock` is pinned to the given block number. */
export interface Eoa7702RetireReads {
  chainId(): Promise<number>
  finalizedBlock(): Promise<{ number: bigint; hash: Hex }>
  spenderState(spender: Address, blockNumber: bigint): Promise<Eoa7702RetireSpenderState>
  permit2Allowance(args: { permit2: Address; owner: Address; token: Address; spender: Address }, blockNumber: bigint): Promise<{ amount: bigint; expiration: bigint }>
  erc20Allowance(args: { token: Address; owner: Address; spender: Address }, blockNumber: bigint): Promise<bigint>
  codeHash(address: Address, blockNumber: bigint): Promise<Hex | null>
}

export interface Eoa7702RetireEvidence {
  finalizedBlock: { number: bigint; hash: Hex }
  target: { policyVersion: number; spender: Address; status: Eoa7702RegistryEntry['status']; revoked: boolean; permit2Amount: bigint }
  successor: {
    policyVersion: number
    spender: Address
    spenderCodeHash: Hex
    activated: boolean
    paused: boolean
    revoked: boolean
    spentLifetime: bigint
    permit2Amount: bigint
    permit2Expiration: bigint
    erc20Allowance: bigint
  }
}

export type Eoa7702RetireCheck = { ok: true; wouldRetire: boolean; evidence: Eoa7702RetireEvidence } | { ok: false; errors: string[] }

/**
 * Read-only. The target row must match chain, owner, version and spender exactly; at ONE finalized
 * block it must be permanently revoked with a zero Permit2 allowance, while the successor is
 * activated, not paused or revoked, runs its pinned code, and still holds its remaining budget as
 * Permit2 allowance (expiry as in its Policy) backed by the shared ERC-20 allowance to Permit2.
 */
export async function checkEoa7702Retirement(
  target: Eoa7702RetireTarget,
  expectedChainId: number,
  deps: { registry: Pick<PostgresEoa7702Registry, 'list'>; reads: Eoa7702RetireReads },
): Promise<Eoa7702RetireCheck> {
  if (target.chainId !== expectedChainId) return { ok: false, errors: ['RETIRE_CHAIN_MISMATCH'] }
  if ((await deps.reads.chainId()) !== target.chainId) return { ok: false, errors: ['RETIRE_RPC_CHAIN_MISMATCH'] }

  const rows = await deps.registry.list(target.chainId, target.owner)
  const current = rows.find((row) => row.policyVersion === target.policyVersion)
  if (current === undefined) return { ok: false, errors: ['RETIRE_TARGET_NOT_REGISTERED'] }
  if (!isAddressEqual(current.spender, target.spender)) return { ok: false, errors: ['RETIRE_TARGET_SPENDER_MISMATCH'] }
  const successor = rows
    .filter((row) => row.status === 'ACTIVE' && row.policyVersion !== target.policyVersion)
    .sort((left, right) => right.policyVersion - left.policyVersion)[0]
  if (successor === undefined) return { ok: false, errors: ['RETIRE_SUCCESSOR_MISSING'] }
  const errors: string[] = []
  if (successor.policyVersion <= current.policyVersion) errors.push('RETIRE_SUCCESSOR_NOT_NEWER')
  if (!isAddressEqual(successor.spender, target.successorSpender)) errors.push('RETIRE_SUCCESSOR_MISMATCH')
  const pinned = successor.spenderCodeHash
  if (pinned === undefined) errors.push('RETIRE_SUCCESSOR_CODE_HASH_UNPINNED')
  if (errors.length > 0 || pinned === undefined) return { ok: false, errors }

  const block = await deps.reads.finalizedBlock()
  const at = block.number
  const [targetState, targetPermit2, successorState, successorPermit2, erc20Allowance, successorCodeHash] = await Promise.all([
    deps.reads.spenderState(current.spender, at),
    deps.reads.permit2Allowance({ permit2: current.policy.permit2, owner: current.owner, token: current.policy.token, spender: current.spender }, at),
    deps.reads.spenderState(successor.spender, at),
    deps.reads.permit2Allowance({ permit2: successor.policy.permit2, owner: successor.owner, token: successor.policy.token, spender: successor.spender }, at),
    deps.reads.erc20Allowance({ token: successor.policy.token, owner: successor.owner, spender: successor.policy.permit2 }, at),
    deps.reads.codeHash(successor.spender, at),
  ])

  if (targetState.policyHash.toLowerCase() !== current.policyHash.toLowerCase()) errors.push('RETIRE_TARGET_POLICY_HASH_MISMATCH')
  if (!targetState.revoked) errors.push('RETIRE_TARGET_NOT_REVOKED')
  if (targetPermit2.amount !== 0n) errors.push('RETIRE_TARGET_PERMIT2_NOT_ZERO')

  if (successorState.policyHash.toLowerCase() !== successor.policyHash.toLowerCase()) errors.push('RETIRE_SUCCESSOR_POLICY_HASH_MISMATCH')
  if (successorCodeHash === null || successorCodeHash !== pinned.toLowerCase()) errors.push('RETIRE_SUCCESSOR_CODE_HASH_MISMATCH')
  if (!successorState.activated) errors.push('RETIRE_SUCCESSOR_NOT_ACTIVATED')
  if (successorState.paused) errors.push('RETIRE_SUCCESSOR_PAUSED')
  if (successorState.revoked) errors.push('RETIRE_SUCCESSOR_REVOKED')
  const remaining = successor.policy.lifetimeBudget - successorState.spentLifetime
  if (
    remaining < 0n ||
    successorPermit2.amount !== remaining ||
    successorPermit2.expiration !== BigInt(successor.policy.expiration)
  )
    errors.push('RETIRE_SUCCESSOR_PERMIT2_UNEXPECTED')
  if (erc20Allowance < successorPermit2.amount) errors.push('RETIRE_SUCCESSOR_ERC20_ALLOWANCE_LOW')
  if (errors.length > 0) return { ok: false, errors }

  return {
    ok: true,
    wouldRetire: current.status === 'ACTIVE',
    evidence: {
      finalizedBlock: block,
      target: { policyVersion: current.policyVersion, spender: current.spender, status: current.status, revoked: targetState.revoked, permit2Amount: targetPermit2.amount },
      successor: {
        policyVersion: successor.policyVersion,
        spender: successor.spender,
        spenderCodeHash: pinned,
        activated: successorState.activated,
        paused: successorState.paused,
        revoked: successorState.revoked,
        spentLifetime: successorState.spentLifetime,
        permit2Amount: successorPermit2.amount,
        permit2Expiration: successorPermit2.expiration,
        erc20Allowance,
      },
    },
  }
}

export type Eoa7702RetireResult =
  | { status: 'CHECKED'; wouldRetire: boolean; evidence: Eoa7702RetireEvidence }
  | { status: 'RETIRED' | 'UNCHANGED'; evidence: Eoa7702RetireEvidence; entry: Eoa7702RegistryEntry }

/**
 * Default is check only. With `write`, a passing check of a still-ACTIVE row runs `beforeWrite` (the
 * backup) and then retires exactly that row; an already RETIRED row is left untouched. Registry
 * `RETIRED` has no on-chain effect: it only stops issuance for that version.
 */
export async function retireEoa7702Spender(
  input: { target: Eoa7702RetireTarget; expectedChainId: number; write: boolean },
  deps: {
    registry: Pick<PostgresEoa7702Registry, 'list' | 'retireExact'>
    reads: Eoa7702RetireReads
    beforeWrite(): Promise<void>
  },
): Promise<Eoa7702RetireResult> {
  const check = await checkEoa7702Retirement(input.target, input.expectedChainId, deps)
  if (!check.ok) throw new Error(`RETIRE_UNVERIFIED:${check.errors.join(',')}`)
  if (!input.write) return { status: 'CHECKED', wouldRetire: check.wouldRetire, evidence: check.evidence }

  const { target } = input
  let status: 'RETIRED' | 'UNCHANGED' = 'UNCHANGED'
  if (check.wouldRetire) {
    await deps.beforeWrite()
    status = await deps.registry.retireExact(
      { chainId: target.chainId, owner: target.owner, policyVersion: target.policyVersion, spender: target.spender },
      { policyVersion: check.evidence.successor.policyVersion, spender: check.evidence.successor.spender, spenderCodeHash: check.evidence.successor.spenderCodeHash },
    )
  }
  const rows = await deps.registry.list(target.chainId, target.owner)
  const retired = rows.find((row) => row.policyVersion === target.policyVersion)
  const kept = rows.find((row) => row.policyVersion === check.evidence.successor.policyVersion)
  if (
    retired === undefined ||
    retired.status !== 'RETIRED' ||
    !isAddressEqual(retired.spender, target.spender) ||
    kept === undefined ||
    kept.status !== 'ACTIVE' ||
    kept.spenderCodeHash?.toLowerCase() !== check.evidence.successor.spenderCodeHash.toLowerCase()
  )
    throw new Error('RETIRE_READBACK_MISMATCH')
  return { status, evidence: check.evidence, entry: retired }
}

/** Server-side only: the RPC URL may carry provider credentials. */
export function createEoa7702RetireReads(client: PublicClient): Eoa7702RetireReads {
  return {
    chainId: () => client.getChainId(),
    async finalizedBlock() {
      const block = await client.getBlock({ blockTag: 'finalized' })
      return { number: block.number, hash: block.hash }
    },
    async spenderState(spender, blockNumber) {
      const at = { address: spender, abi: spenderAbi, blockNumber } as const
      const [policyHash, activated, paused, revoked, spentLifetime] = await Promise.all([
        client.readContract({ ...at, functionName: 'POLICY_HASH' }),
        client.readContract({ ...at, functionName: 'activated' }),
        client.readContract({ ...at, functionName: 'paused' }),
        client.readContract({ ...at, functionName: 'revoked' }),
        client.readContract({ ...at, functionName: 'spentLifetime' }),
      ])
      return { policyHash, activated, paused, revoked, spentLifetime }
    },
    async permit2Allowance({ permit2, owner, token, spender }, blockNumber) {
      const [amount, expiration] = await client.readContract({ address: permit2, abi: permit2Abi, functionName: 'allowance', args: [owner, token, spender], blockNumber })
      return { amount, expiration: BigInt(expiration) }
    },
    erc20Allowance: ({ token, owner, spender }, blockNumber) =>
      client.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, spender], blockNumber }),
    async codeHash(address, blockNumber) {
      const code = await client.getCode({ address, blockNumber })
      return code === undefined || code === '0x' ? null : keccak256(code)
    },
  }
}
