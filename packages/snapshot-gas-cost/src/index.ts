import { TransactionReceipt, TransactionResponse } from '@ethersproject/abstract-provider'
import { BigNumber } from '@ethersproject/bignumber'
import { ContractTransaction } from '@ethersproject/contracts'
import { expect } from 'chai'

/** Chai + `mocha-chai-jest-snapshot` (register plugin in test setup). */
type SnapshotAssertion = ReturnType<typeof expect> & { toMatchSnapshot(message?: string): void }

function expectSnapshot(value: unknown): SnapshotAssertion {
  return expect(value) as SnapshotAssertion
}

/**
 * Gas snapshots use `expect(...).toMatchSnapshot()` from `mocha-chai-jest-snapshot`.
 * Register `jestSnapshotPlugin()` once in your test entry (e.g. shared `expect.ts`).
 */
export default async function snapshotGasCost(
  x:
    | TransactionResponse
    | Promise<TransactionResponse>
    | TransactionResponse[]
    | Promise<TransactionResponse>[]
    | ContractTransaction
    | Promise<ContractTransaction>
    | TransactionReceipt
    | Promise<BigNumber>
    | BigNumber
    | Promise<number>
    | number
): Promise<void> {
  const unpromised = await x
  if (Array.isArray(unpromised)) {
    const unpromisedDeep = await Promise.all(unpromised.map(async (p) => await p))
    const waited = await Promise.all(unpromisedDeep.map(async (p) => p.wait()))
    expectSnapshot({
      gasUsed: waited.reduce((m, v) => m + v.gasUsed.toNumber(), 0),
      calldataByteLength: unpromisedDeep.reduce((m, v) => m + v.data.length / 2 - 1, 0),
    }).toMatchSnapshot()
  } else if (typeof unpromised === 'number') {
    expectSnapshot(unpromised).toMatchSnapshot()
  } else if ('wait' in unpromised) {
    const waited = await unpromised.wait()
    expectSnapshot({
      gasUsed: waited.gasUsed.toNumber(),
      calldataByteLength: unpromised.data.length / 2 - 1,
    }).toMatchSnapshot()
  } else if (BigNumber.isBigNumber(unpromised)) {
    expectSnapshot(unpromised.toNumber()).toMatchSnapshot()
  }
}
