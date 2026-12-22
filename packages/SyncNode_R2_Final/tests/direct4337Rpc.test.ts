import { keccak256, type Address } from 'viem'
import { describe, expect, it, vi } from 'vitest'
import { createDirect4337Plan } from '../src/level3/direct4337Plan.js'
import { createDirect4337Transport } from '../src/level3/direct4337Rpc.js'
import { controlledAccountCodeHash } from '../src/sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'

const address = (n: number): Address => `0x${n.toString(16).padStart(40, '0')}`
const pin = keccak256('0x6000')
const transportPlan = createDirect4337Plan({
  planId: 'transport-plan',
  policyId: 'transport-policy',
  chainId: 11155111,
  controller: address(1),
  executionAccount: address(4),
  binding: {
    chainId: 11155111,
    entryPoint: ENTRY_POINT_V07,
    factory: address(2),
    implementation: address(3),
    codeHash: controlledAccountCodeHash(address(3)),
    paymaster: address(5),
    paymasterSigner: address(6),
    permit2: address(7),
  },
  entryPointCodeHash: pin,
  implementationCodeHash: pin,
  paymasterCodeHash: pin,
  permit2CodeHash: pin,
  spenderCodeHash: pin,
  tokenCodeHash: pin,
  currentErc20Allowance: 0n,
  minActiveWindow: 300n,
  spender: address(8),
  policy: {
    owner: address(4),
    token: address(9),
    permit2: address(7),
    treasury: address(10),
    operator: address(11),
    guardian: address(1),
    maxPerOperation: 10n,
    maxPerDay: 20n,
    lifetimeBudget: 100n,
    expiration: 1_800_100_000,
    mode: 'STANDING',
    permittedOperations: `0x${'00'.repeat(32)}`,
    version: 1,
  },
  approvedAmount: 100n,
  permit2Expiration: 1_800_100_000n,
  nonce: 7n,
  permit2Nonce: 0n,
  createdAt: 1_800_000_000n,
  expiresAt: 1_800_000_900n,
})
const stub = {
  paymaster: transportPlan.binding.paymaster,
  paymasterData: '0x1234' as const,
  paymasterVerificationGasLimit: 200_000n,
  paymasterPostOpGasLimit: 0n,
  isFinal: false as const,
}

describe('Direct4337 RPC transport', () => {
  it('uses v0.7 wire fields, the exact batch and stub, without factory or a user signature', async () => {
    const rpc = vi.fn(async (method: string) => {
      if (method === 'eth_supportedEntryPoints') return [ENTRY_POINT_V07]
      if (method === 'pimlico_getUserOperationGasPrice')
        return { fast: { maxFeePerGas: '0x64', maxPriorityFeePerGas: '0x32' } }
      if (method === 'eth_estimateUserOperationGas')
        return {
          callGasLimit: '0x100',
          verificationGasLimit: '0x200',
          preVerificationGas: '0x300',
        }
      throw new Error('unexpected RPC')
    })
    const operation = await createDirect4337Transport(rpc).estimate(transportPlan, stub)
    expect(operation.nonce).toBe(7n)
    expect(operation.callData).toBe(transportPlan.callData)
    expect(operation.callGasLimit).toBe(256n)
    expect(operation.maxFeePerGas).toBe(150n)
    expect(operation.paymasterVerificationGasLimit).toBe(200_000n)
    expect(operation.deployment).toBeUndefined()
    expect(rpc.mock.calls.map(([method]) => method)).toEqual([
      'eth_supportedEntryPoints',
      'pimlico_getUserOperationGasPrice',
      'eth_estimateUserOperationGas',
    ])
  })

  it('refuses an unsupported EntryPoint before estimation', async () => {
    const rpc = vi.fn(async () => [])
    await expect(createDirect4337Transport(rpc).estimate(transportPlan, stub)).rejects.toThrow(
      'ENTRYPOINT_UNSUPPORTED',
    )
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('refuses malformed gas estimates without any alternative transaction path', async () => {
    const rpc = vi.fn(async (method: string) => {
      if (method === 'eth_supportedEntryPoints') return [ENTRY_POINT_V07]
      if (method === 'pimlico_getUserOperationGasPrice')
        return { fast: { maxFeePerGas: '0x64', maxPriorityFeePerGas: '0x32' } }
      return { callGasLimit: 9999999999999999 }
    })
    await expect(createDirect4337Transport(rpc).estimate(transportPlan, stub)).rejects.toThrow()
    expect(rpc.mock.calls.some(([method]) => method === 'eth_sendTransaction')).toBe(false)
  })
})
