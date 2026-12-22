import { parseAbiItem, type Address, type Hex, type PublicClient } from 'viem'
import type { Eoa7702IssuanceReads } from './eoa7702Issuance.js'
import { verifyEoa7702Receipt, type Eoa7702ReceiptEvidence, type Eoa7702Snapshot } from './eoa7702Reconcile.js'
import { readEoa7702Snapshot } from './eoa7702Snapshot.js'
import { isEoa7702Terminal, type Eoa7702Record, type PostgresEoa7702Store } from './eoa7702Store.js'

export interface Eoa7702ReconcileReads extends Pick<Eoa7702IssuanceReads, 'expiryProof'> {
  /** The UserOperationEvent for `userOpHash` within the lookback window, or null. */
  findUserOperationEvent(entryPoint: Address, userOpHash: Hex): Promise<{ txHash: Hex; blockNumber: bigint } | null>
  bundle(txHash: Hex): Promise<Omit<Eoa7702ReceiptEvidence, 'snapshot' | 'chainId'> & { blockNumber: bigint }>
  snapshotAt(record: Eoa7702Record, blockNumber: bigint): Promise<Eoa7702Snapshot>
}

export interface Eoa7702ReconcilerDeps {
  store: Pick<PostgresEoa7702Store, 'get' | 'cas' | 'expire'>
  reads: Eoa7702ReconcileReads
  confirmations: bigint
  log(event: Record<string, unknown>): void
  /** Injected only by tests; production uses the full §8 check. */
  verify?: typeof verifyEoa7702Receipt
}

function codeOf(error: unknown): string {
  return error instanceof Error && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message) ? error.message : 'VERIFICATION_ERROR'
}

/**
 * Moves a plan forward from chain evidence only. A found event is CONFIRMED or REVERTED only after
 * the full receipt check; anything short of that is PENDING_VERIFICATION with a bounded code. Without
 * an event, only a finalized expiry proof ends the plan. Never releases budget.
 */
export function createEoa7702Reconciler(deps: Eoa7702ReconcilerDeps) {
  const verify = deps.verify ?? verifyEoa7702Receipt

  async function tryExpire(record: Eoa7702Record): Promise<Eoa7702Record> {
    const nonceKey = record.operation === undefined ? 0n : record.operation.nonce >> 64n
    try {
      const proof = await deps.reads.expiryProof({
        owner: record.plan.owner,
        entryPoint: record.plan.binding.entryPoint,
        nonceKey,
        chainId: record.plan.chainId,
      })
      return await deps.store.expire(record.plan.planId, proof)
    } catch {
      deps.log({ event: 'level3-eoa7702-expiry-deferred', planId: record.plan.planId, code: 'EXPIRY_PROOF_UNAVAILABLE' })
      return record
    }
  }

  return async function reconcile(planId: string): Promise<Eoa7702Record> {
    const record = await deps.store.get(planId)
    if (isEoa7702Terminal(record.state)) return record
    if (record.state === 'ISSUED' || record.state === 'RESERVED' || record.userOpHash === undefined) return tryExpire(record)

    const found = await deps.reads.findUserOperationEvent(record.plan.binding.entryPoint, record.userOpHash)
    if (found === null) return record.state === 'PENDING_VERIFICATION' ? record : tryExpire(record)

    const bundle = await deps.reads.bundle(found.txHash)
    const snapshot = await deps.reads.snapshotAt(record, bundle.blockNumber)
    const { blockNumber: _blockNumber, ...rest } = bundle
    try {
      const outcome = await verify(record, { ...rest, chainId: record.plan.chainId, snapshot }, deps.confirmations)
      const next = await deps.store.cas(planId, ['SPONSORED', 'PENDING_VERIFICATION'], { state: outcome, txHash: found.txHash })
      deps.log({ event: 'level3-eoa7702-reconciled', planId, state: outcome, txHash: found.txHash })
      return next
    } catch (error) {
      const code = codeOf(error)
      deps.log({ event: 'level3-eoa7702-verification-pending', planId, code, txHash: found.txHash })
      return deps.store.cas(planId, ['SPONSORED', 'PENDING_VERIFICATION'], {
        state: 'PENDING_VERIFICATION',
        txHash: found.txHash,
        verificationErrorCode: code,
      })
    }
  }
}

const userOperationEvent = parseAbiItem(
  'event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)',
)

/** Providers cap `eth_getLogs` at `toBlock - fromBlock <= 10,000` (Infura on Sepolia). */
export const EOA7702_LOG_RANGE_LIMIT = 10_000n

/** Inclusive `[from, to]` ranges covering `lookbackBlocks` back from `latest`, newest first, each within `span`. */
export function eoa7702LogSearchRanges(latest: bigint, lookbackBlocks: bigint, span = EOA7702_LOG_RANGE_LIMIT): { fromBlock: bigint; toBlock: bigint }[] {
  if (span <= 0n || lookbackBlocks < 0n) throw new Error('LOG_RANGE_INVALID')
  const earliest = latest > lookbackBlocks ? latest - lookbackBlocks : 0n
  const ranges: { fromBlock: bigint; toBlock: bigint }[] = []
  let toBlock = latest
  for (;;) {
    const fromBlock = toBlock - earliest > span ? toBlock - span : earliest
    ranges.push({ fromBlock, toBlock })
    if (fromBlock === earliest) return ranges
    toBlock = fromBlock - 1n
  }
}

/** Server-side only. `lookbackBlocks` bounds the log search (Sepolia ≈ 12 s per block). */
export function createEoa7702ReconcileReads(
  client: PublicClient,
  issuanceReads: Pick<Eoa7702IssuanceReads, 'expiryProof'>,
  lookbackBlocks = 20_000n,
): Eoa7702ReconcileReads {
  return {
    ...issuanceReads,
    async findUserOperationEvent(entryPoint, userOpHash) {
      const latest = await client.getBlockNumber()
      const logs = []
      for (const range of eoa7702LogSearchRanges(latest, lookbackBlocks)) {
        logs.push(...(await client.getLogs({ address: entryPoint, event: userOperationEvent, args: { userOpHash }, ...range })))
      }
      const [log] = logs
      if (logs.length !== 1 || log === undefined || log.transactionHash === null || log.blockNumber === null) return null
      return { txHash: log.transactionHash, blockNumber: log.blockNumber }
    },
    async bundle(txHash) {
      const [transaction, receipt, latest] = await Promise.all([
        client.getTransaction({ hash: txHash }),
        client.getTransactionReceipt({ hash: txHash }),
        client.getBlockNumber(),
      ])
      return {
        blockHash: receipt.blockHash,
        blockNumber: receipt.blockNumber,
        status: receipt.status,
        confirmations: latest - receipt.blockNumber + 1n,
        transaction: {
          to: transaction.to,
          input: transaction.input,
          type: transaction.type,
          ...(transaction.authorizationList === undefined
            ? {}
            : {
                authorizationList: transaction.authorizationList.map((a) => ({
                  address: a.address,
                  chainId: a.chainId,
                  nonce: a.nonce,
                  r: a.r,
                  s: a.s,
                  yParity: a.yParity ?? 0,
                })),
              }),
        },
        logs: receipt.logs.map((log) => ({ address: log.address, topics: log.topics, data: log.data })),
      }
    },
    snapshotAt: (record, blockNumber) =>
      readEoa7702Snapshot(
        client,
        {
          owner: record.plan.owner,
          token: record.plan.policy.token,
          permit2: record.plan.binding.permit2,
          spender: record.plan.spender,
          entryPoint: record.plan.binding.entryPoint,
          delegateImplementation: record.plan.binding.delegateImplementation,
          nonceKey: record.operation === undefined ? 0n : record.operation.nonce >> 64n,
        },
        blockNumber,
      ),
  }
}
