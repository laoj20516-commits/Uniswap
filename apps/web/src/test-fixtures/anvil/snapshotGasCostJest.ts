/**
 * Jest port of `@laotl5342/snapshot-gas-cost` snapshot shape ({ gasUsed, calldataByteLength }).
 * Hardhat/Mocha suites use the package directly; Jest fork integration uses this helper to avoid
 * mocha-chai-jest-snapshot conflicting with Jest's snapshot lifecycle.
 */
import type { TransactionResponse } from '@ethersproject/abstract-provider'
import { expect } from '@jest/globals'

function gasUsedToNumber(gasUsed: bigint | { toNumber: () => number }): number {
  return typeof gasUsed === 'bigint' ? Number(gasUsed) : gasUsed.toNumber()
}

export default async function snapshotGasCost(tx: TransactionResponse): Promise<void> {
  const receipt = await tx.wait()
  const gasUsed = gasUsedToNumber(receipt.gasUsed)
  if (typeof tx.data === 'string') {
    expect({
      gasUsed,
      calldataByteLength: tx.data.length / 2 - 1,
    }).toMatchSnapshot()
    return
  }
  expect(gasUsed).toMatchSnapshot()
}
