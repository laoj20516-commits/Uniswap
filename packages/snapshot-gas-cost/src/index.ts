import { TransactionReceipt, TransactionResponse } from '@ethersproject/abstract-provider'
import { BigNumber } from '@ethersproject/bignumber'
import { ContractTransaction } from '@ethersproject/contracts'
import { expect } from 'chai'

/** Chai + `mocha-chai-jest-snapshot` (register plugin in test setup). */
type SnapshotAssertion = ReturnType<typeof expect> & { toMatchSnapshot(message?: string): void }

function expectSnapshot(value: unknown): SnapshotAssertion {
  return expect(value) as SnapshotAssertion
}

function gasUsedToNumber(gasUsed: bigint | { toNumber: () => number }): number {
  return typeof gasUsed === 'bigint' ? Number(gasUsed) : gasUsed.toNumber()
}

/**
 * Duck-typed waitable tx — covers ethers v5 ContractTransaction and v6 ContractTransactionResponse.
 * `wait` is intentionally loose: v6 allows confirmations and may resolve `null`.
 */
type WaitableTransaction = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  wait: (...args: any[]) => Promise<any>
  data?: string
}

type DeployedContract = {
  deployTransaction?: () => WaitableTransaction | null
  deploymentTransaction?: () => WaitableTransaction | null
}

/**
 * Gas snapshots use `expect(...).toMatchSnapshot()` from `mocha-chai-jest-snapshot`.
 * Register `jestSnapshotPlugin()` once in your test entry (e.g. shared `expect.ts`).
 *
 * Supports ethers v5 (@ethersproject) and ethers v6 (bigint gasUsed, deploymentTransaction).
 */
export default async function snapshotGasCost(
  x:
    | TransactionResponse
    | Promise<TransactionResponse>
    | TransactionResponse[]
    | Promise<TransactionResponse>[]
    | ContractTransaction
    | Promise<ContractTransaction>
    /** ethers v6 `ContractTransactionResponse` / any waitable tx (structural). */
    | WaitableTransaction
    | Promise<WaitableTransaction>
    | TransactionReceipt
    | Promise<BigNumber>
    | BigNumber
    | Promise<number>
    | number
    | Promise<bigint>
    | bigint
    | DeployedContract
    | Promise<DeployedContract>
): Promise<void> {
  const unpromised = await x

  if (Array.isArray(unpromised)) {
    const unpromisedDeep = await Promise.all(unpromised.map(async (p) => await p))
    const waited = await Promise.all(unpromisedDeep.map(async (p) => p.wait()))
    expectSnapshot({
      gasUsed: waited.reduce((m, v) => m + gasUsedToNumber(v.gasUsed), 0),
      calldataByteLength: unpromisedDeep.reduce((m, v) => m + v.data.length / 2 - 1, 0),
    }).toMatchSnapshot()
  } else if (typeof unpromised === 'number' || typeof unpromised === 'bigint') {
    expectSnapshot(Number(unpromised)).toMatchSnapshot()
  } else if (
    typeof unpromised === 'object' &&
    unpromised !== null &&
    ('deployTransaction' in unpromised || 'deploymentTransaction' in unpromised)
  ) {
    const contract = unpromised as DeployedContract
    const tx = contract.deploymentTransaction?.() ?? contract.deployTransaction?.()
    if (tx) {
      const receipt = await tx.wait()
      expectSnapshot(gasUsedToNumber(receipt.gasUsed)).toMatchSnapshot()
    }
  } else if (typeof unpromised === 'object' && unpromised !== null && 'wait' in unpromised) {
    const tx = unpromised as WaitableTransaction
    const waited = await tx.wait()
    if (!waited) {
      throw new Error('snapshotGasCost: transaction wait() returned null')
    }
    const gasUsed = gasUsedToNumber(waited.gasUsed)
    if (typeof tx.data === 'string') {
      expectSnapshot({
        gasUsed,
        calldataByteLength: tx.data.length / 2 - 1,
      }).toMatchSnapshot()
    } else {
      expectSnapshot(gasUsed).toMatchSnapshot()
    }
  } else if (BigNumber.isBigNumber(unpromised)) {
    expectSnapshot(unpromised.toNumber()).toMatchSnapshot()
  }
}
