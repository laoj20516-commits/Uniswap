import { keccak256, type Address, type Hex } from 'viem'
import {
  EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI,
  EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI,
  buildEoa7702CleanupFundingTransaction,
  checkEoa7702CleanupFunding,
  type Eoa7702CleanupFundingTransaction,
  type Eoa7702CleanupWorld,
} from './eoa7702Cleanup.js'

/** Written before the signed funding transaction is sent; its presence blocks every further send. */
export interface Eoa7702FundingAttempt {
  txHash: Hex
  chainId: number
  from: Address
  to: Address
  value: string
  gas: string
  maxFeePerGas: string
  maxPriorityFeePerGas: string
  nonce: number
  signedAt: string
}

export interface Eoa7702FundingReceipt {
  status: 'success' | 'reverted'
  blockNumber: bigint
  gasUsed: bigint
  effectiveGasPrice: bigint
}

export interface Eoa7702FundingDeps {
  readWorld(): Promise<Eoa7702CleanupWorld>
  loadAttempt(): Promise<Eoa7702FundingAttempt | null>
  /** Must refuse to overwrite an existing record. */
  saveAttempt(attempt: Eoa7702FundingAttempt): Promise<void>
  sign(transaction: Eoa7702CleanupFundingTransaction): Promise<Hex>
  sendRaw(serialized: Hex): Promise<Hex>
  /** null when no receipt arrived in time. */
  waitForReceipt(hash: Hex): Promise<Eoa7702FundingReceipt | null>
  receipt(hash: Hex): Promise<Eoa7702FundingReceipt | null>
  now(): Date
  log(event: Record<string, unknown>): void
}

export type Eoa7702FundingResult =
  | { status: 'CHECKED'; ready: boolean; errors: string[]; transaction: Eoa7702CleanupFundingTransaction; world: Eoa7702CleanupWorld }
  | { status: 'REFUSED'; errors: string[] }
  | { status: 'EXISTING_ATTEMPT'; attempt: Eoa7702FundingAttempt; receipt: Eoa7702FundingReceipt | null }
  | { status: 'CONFIRMED' | 'REVERTED'; txHash: Hex; receipt: Eoa7702FundingReceipt }
  | { status: 'UNKNOWN'; txHash: Hex; reason: 'SEND_FAILED' | 'SEND_HASH_MISMATCH' | 'RECEIPT_TIMEOUT' }

/**
 * Default is check only. A send needs `broadcast` and the caller's fixed nonce, equal to the funder's
 * latest and pending nonce; every pre-funding check must pass. The signed transaction's hash is
 * recorded before it is sent and the send is never repeated: an unclear outcome is returned as
 * UNKNOWN, and any recorded attempt makes later runs only look the hash up on chain.
 */
export async function runEoa7702CleanupFunding(
  input: { chainId: number; owner: Address; funder: Address; broadcast: boolean; nonce?: number },
  deps: Eoa7702FundingDeps,
): Promise<Eoa7702FundingResult> {
  const existing = await deps.loadAttempt()
  if (existing !== null) return { status: 'EXISTING_ATTEMPT', attempt: existing, receipt: await deps.receipt(existing.txHash) }

  const world = await deps.readWorld()
  const errors = checkEoa7702CleanupFunding(world, { chainId: input.chainId, owner: input.owner, funder: input.funder })
  if (input.nonce !== undefined && (input.nonce !== world.funder.nonceLatest || input.nonce !== world.funder.noncePending))
    errors.push('CLEANUP_FUNDING_NONCE_MISMATCH')
  const transaction = buildEoa7702CleanupFundingTransaction({
    chainId: input.chainId,
    funder: input.funder,
    owner: input.owner,
    nonce: input.nonce ?? world.funder.nonceLatest,
  })
  if (!input.broadcast) return { status: 'CHECKED', ready: errors.length === 0, errors, transaction, world }
  if (input.nonce === undefined) errors.push('CLEANUP_FUNDING_NONCE_REQUIRED')
  if (errors.length > 0) return { status: 'REFUSED', errors }

  const serialized = await deps.sign(transaction)
  const txHash = keccak256(serialized)
  await deps.saveAttempt({
    txHash,
    chainId: transaction.chainId,
    from: transaction.from,
    to: transaction.to,
    value: transaction.value.toString(),
    gas: transaction.gas.toString(),
    maxFeePerGas: transaction.maxFeePerGas.toString(),
    maxPriorityFeePerGas: transaction.maxPriorityFeePerGas.toString(),
    nonce: transaction.nonce,
    signedAt: deps.now().toISOString(),
  })
  deps.log({
    event: 'level3-eoa7702-cleanup-funding-signed',
    txHash,
    nonce: transaction.nonce,
    feeCapWei: EOA7702_CLEANUP_FUNDING_FEE_CAP_WEI.toString(),
    maxTotalWei: EOA7702_CLEANUP_FUNDING_MAX_TOTAL_WEI.toString(),
  })
  let sent: Hex
  try {
    sent = await deps.sendRaw(serialized)
  } catch {
    deps.log({ event: 'level3-eoa7702-cleanup-funding-unknown', txHash, reason: 'SEND_FAILED' })
    return { status: 'UNKNOWN', txHash, reason: 'SEND_FAILED' }
  }
  if (sent.toLowerCase() !== txHash.toLowerCase()) {
    deps.log({ event: 'level3-eoa7702-cleanup-funding-unknown', txHash, reason: 'SEND_HASH_MISMATCH' })
    return { status: 'UNKNOWN', txHash, reason: 'SEND_HASH_MISMATCH' }
  }
  deps.log({ event: 'level3-eoa7702-cleanup-funding-sent', txHash })
  const receipt = await deps.waitForReceipt(txHash)
  if (receipt === null) {
    deps.log({ event: 'level3-eoa7702-cleanup-funding-unknown', txHash, reason: 'RECEIPT_TIMEOUT' })
    return { status: 'UNKNOWN', txHash, reason: 'RECEIPT_TIMEOUT' }
  }
  return { status: receipt.status === 'success' ? 'CONFIRMED' : 'REVERTED', txHash, receipt }
}
