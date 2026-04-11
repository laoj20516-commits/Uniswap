import type { BaseContract, ContractTransactionResponse, TransactionReceipt } from 'ethers'
import { expect } from './expect'

export default async function snapshotGasCost(
  x:
    | ContractTransactionResponse
    | Promise<ContractTransactionResponse>
    | TransactionReceipt
    | Promise<TransactionReceipt>
    | Promise<bigint>
    | bigint
    | BaseContract
    | Promise<BaseContract>
): Promise<void> {
  const resolved = await x
  if (resolved && typeof resolved === 'object' && 'deploymentTransaction' in resolved) {
    const c = resolved as BaseContract
    const tx = c.deploymentTransaction()
    if (tx) {
      const receipt = await tx.wait()
      if (receipt) {
        expect(Number(receipt.gasUsed)).toMatchSnapshot()
      }
    }
  } else if (resolved && typeof resolved === 'object' && 'wait' in resolved && typeof (resolved as ContractTransactionResponse).wait === 'function') {
    const waited = await (resolved as ContractTransactionResponse).wait()
    if (waited) {
      expect(Number(waited.gasUsed)).toMatchSnapshot()
    }
  } else if (typeof resolved === 'bigint') {
    expect(Number(resolved)).toMatchSnapshot()
  }
}
