import { createPublicClient, http, parseAbi, toHex, type Address, type Hex } from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { z } from 'zod'
import {
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  sponsoredPlanPaymasterAbi,
  verifyLevel2Binding,
} from '../sponsored/accounts.js'
import {
  parseUserOperation,
  signableUserOperation,
  STUB_SIGNATURE,
  type SignableUserOperation,
} from '../sponsored/userOperation.js'
import type {
  Direct4337Adapter,
  Direct4337ReceiptEvidence,
  Direct4337Record,
  Direct4337Transport,
} from './direct4337.js'
import type { Direct4337Plan, Direct4337Reads } from './direct4337Plan.js'

const quantity = z
  .string()
  .regex(/^0x[0-9a-fA-F]{1,64}$/)
  .transform(BigInt)
const estimateSchema = z.object({
  callGasLimit: quantity,
  verificationGasLimit: quantity,
  preVerificationGas: quantity,
})
const feeSchema = z.object({
  fast: z.object({ maxFeePerGas: quantity, maxPriorityFeePerGas: quantity }),
})
const hashSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((value): Hex => `0x${value.slice(2)}`)

export type Direct4337Rpc = (method: string, params: readonly unknown[]) => Promise<unknown>

/** Server-side only: URL may contain provider credentials. Errors never print response bodies or URLs. */
export function direct4337HttpRpc(url: string): Direct4337Rpc {
  return async (method, params) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!response.ok) throw new Error('BUNDLER_UNAVAILABLE')
    const body: unknown = await response.json()
    if (typeof body !== 'object' || body === null || !('result' in body) || 'error' in body)
      throw new Error('BUNDLER_RPC_REFUSED')
    return body.result
  }
}

function rpcOperation(op: SignableUserOperation) {
  return {
    sender: op.sender,
    nonce: toHex(op.nonce),
    callData: op.callData,
    callGasLimit: toHex(op.callGasLimit),
    verificationGasLimit: toHex(op.verificationGasLimit),
    preVerificationGas: toHex(op.preVerificationGas),
    maxFeePerGas: toHex(op.maxFeePerGas),
    maxPriorityFeePerGas: toHex(op.maxPriorityFeePerGas),
    paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit),
    paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit),
  }
}

export function createDirect4337Transport(rpc: Direct4337Rpc): Direct4337Transport {
  return {
    async estimate(plan, stub) {
      const entryPoints = await rpc('eth_supportedEntryPoints', [])
      if (
        !Array.isArray(entryPoints) ||
        !entryPoints.some(
          (address: unknown) =>
            typeof address === 'string' &&
            address.toLowerCase() === plan.binding.entryPoint.toLowerCase(),
        )
      )
        throw new Error('ENTRYPOINT_UNSUPPORTED')
      const fees = feeSchema.parse(await rpc('pimlico_getUserOperationGasPrice', [])).fast
      const op: SignableUserOperation = {
        sender: plan.executionAccount,
        nonce: plan.nonce,
        callData: plan.callData,
        callGasLimit: 500_000n,
        verificationGasLimit: 500_000n,
        preVerificationGas: 60_000n,
        maxFeePerGas: (fees.maxFeePerGas * 3n) / 2n,
        maxPriorityFeePerGas: (fees.maxPriorityFeePerGas * 3n) / 2n,
        paymasterVerificationGasLimit: stub.paymasterVerificationGasLimit,
        paymasterPostOpGasLimit: stub.paymasterPostOpGasLimit,
      }
      const estimate = estimateSchema.parse(
        await rpc('eth_estimateUserOperationGas', [
          {
            ...rpcOperation(op),
            paymaster: stub.paymaster,
            paymasterData: stub.paymasterData,
            signature: STUB_SIGNATURE,
          },
          plan.binding.entryPoint,
        ]),
      )
      const parsed = parseUserOperation({
        ...rpcOperation({ ...op, ...estimate }),
        paymaster: stub.paymaster,
        paymasterData: stub.paymasterData,
      })
      if (!parsed.ok) throw new Error('ESTIMATE_MALFORMED')
      const result = signableUserOperation(parsed.userOp)
      if (result === null) throw new Error('ESTIMATE_INCOMPLETE')
      return result
    },
    async submit(record) {
      return hashSchema.parse(await rpc('eth_sendUserOperation', direct4337SendUserOperationParams(record)))
    },
  }
}

/** The exact `eth_sendUserOperation` params the transport submits for a signed, sponsored record. */
export function direct4337SendUserOperationParams(
  record: Parameters<Direct4337Transport['submit']>[0],
): readonly unknown[] {
  return [
    {
      ...rpcOperation(record.operation),
      paymaster: record.plan.binding.paymaster,
      paymasterData: record.paymasterData,
      signature: record.signature,
    },
    record.plan.binding.entryPoint,
  ]
}

/** Same wire format for an operation built outside a plan record (local negative tests only). */
export function direct4337RawSendUserOperationParams(args: {
  operation: SignableUserOperation
  paymaster: Address
  paymasterData: Hex
  signature: Hex
  entryPoint: Address
}): readonly unknown[] {
  return [
    { ...rpcOperation(args.operation), paymaster: args.paymaster, paymasterData: args.paymasterData, signature: args.signature },
    args.entryPoint,
  ]
}

/** The bundler supplies only a transaction locator. All evidence is fetched independently. */
export async function reconcileDirect4337(
  adapter: Direct4337Adapter,
  rpc: Direct4337Rpc,
  chain: {
    evidence(record: Direct4337Record, txHash: Hex): Promise<Direct4337ReceiptEvidence>
  },
  planId: string,
  confirmations: bigint,
): Promise<Direct4337Record> {
  const record = await adapter.sponsor.expire(planId)
  if (record.state === 'CONFIRMED' || record.state === 'REVERTED' || record.state === 'EXPIRED')
    return record
  if (record.userOpHash === undefined) return adapter.sponsor.expire(planId)
  const located = await rpc('eth_getUserOperationReceipt', [record.userOpHash])
  if (located === null)
    return record.state === 'PENDING_VERIFICATION' ? record : adapter.sponsor.expire(planId)
  const receipt = z
    .object({
      userOpHash: hashSchema,
      receipt: z.object({ transactionHash: hashSchema }),
    })
    .parse(located)
  if (receipt.userOpHash.toLowerCase() !== record.userOpHash.toLowerCase())
    throw new Error('BUNDLER_HASH_MISMATCH')
  return adapter.confirm(
    planId,
    await chain.evidence(record, receipt.receipt.transactionHash),
    confirmations,
  )
}

const policyAbi = parseAbi([
  'function POLICY_HASH() view returns (bytes32)',
  'function activated() view returns (bool)',
  'function paused() view returns (bool)',
  'function revoked() view returns (bool)',
  'function spentLifetime() view returns (uint256)',
])
const erc20Abi = parseAbi([
  'function allowance(address owner,address spender) view returns (uint256)',
])
const permit2Abi = parseAbi([
  'function allowance(address owner,address token,address spender) view returns (uint160 amount,uint48 expiration,uint48 nonce)',
])

/** Independent execution-RPC readback. The caller pins all runtime hashes when issuing the plan. */
export function createDirect4337Chain(
  rpcUrl: string,
  generation: Direct4337Plan['binding'],
  minPaymasterStake: bigint,
  approvedTokens: readonly {
    chainId: number
    address: Address
    runtimeCodeHash: Hex
  }[] = [],
): Direct4337Reads & {
  evidence(record: Direct4337Record, txHash: Hex): Promise<Direct4337ReceiptEvidence>
} {
  const client = createPublicClient({ transport: http(rpcUrl) })
  const readPolicy = async (spender: Address, blockNumber?: bigint) => {
    const [hash, activated, paused, revoked] = await Promise.all([
      client.readContract({
        address: spender,
        abi: policyAbi,
        functionName: 'POLICY_HASH',
        ...(blockNumber === undefined ? {} : { blockNumber }),
      }),
      client.readContract({
        address: spender,
        abi: policyAbi,
        functionName: 'activated',
        ...(blockNumber === undefined ? {} : { blockNumber }),
      }),
      client.readContract({
        address: spender,
        abi: policyAbi,
        functionName: 'paused',
        ...(blockNumber === undefined ? {} : { blockNumber }),
      }),
      client.readContract({
        address: spender,
        abi: policyAbi,
        functionName: 'revoked',
        ...(blockNumber === undefined ? {} : { blockNumber }),
      }),
    ])
    return { hash, activated, paused, revoked }
  }
  const readAllowances = async (plan: Direct4337Plan, blockNumber?: bigint) => {
    const at = blockNumber === undefined ? {} : { blockNumber }
    const [erc20, [amount, expiration, nonce]] = await Promise.all([
      client.readContract({
        address: plan.policy.token,
        abi: erc20Abi,
        functionName: 'allowance',
        args: [plan.executionAccount, plan.policy.permit2],
        ...at,
      }),
      client.readContract({
        address: plan.policy.permit2,
        abi: permit2Abi,
        functionName: 'allowance',
        args: [plan.executionAccount, plan.policy.token, plan.spender],
        ...at,
      }),
    ])
    return {
      erc20,
      amount,
      expiration: BigInt(expiration),
      nonce: BigInt(nonce),
    }
  }
  return {
    chainId: () => client.getChainId(),
    isTokenAllowed: async (chainId, token, codeHash) =>
      approvedTokens.some(
        (entry) =>
          entry.chainId === chainId &&
          entry.address.toLowerCase() === token.toLowerCase() &&
          entry.runtimeCodeHash.toLowerCase() === codeHash.toLowerCase(),
      ),
    async expiryProof(plan) {
      const chainId = await client.getChainId()
      if (chainId !== plan.chainId) throw new Error('CHAIN_MISMATCH')
      const block = await client.getBlock({ blockTag: 'finalized' })
      if (!block.hash || block.number === null) throw new Error('FINALITY_UNAVAILABLE')
      const nonce = await client.readContract({
        address: plan.binding.entryPoint,
        abi: entryPoint07Abi,
        functionName: 'getNonce',
        args: [plan.executionAccount, 0n],
        blockNumber: block.number,
      })
      if ((await client.getBlock({ blockNumber: block.number })).hash !== block.hash)
        throw new Error('REORG_DETECTED')
      return {
        chainId,
        account: plan.executionAccount,
        entryPoint: plan.binding.entryPoint,
        nonce,
        timestamp: block.timestamp,
        blockHash: block.hash,
      }
    },
    timestamp: async () => (await client.getBlock()).timestamp,
    getCode: (address, blockNumber) =>
      client.getCode({
        address,
        ...(blockNumber === undefined ? {} : { blockNumber }),
      }),
    nonce: (account) =>
      client.readContract({
        address: generation.entryPoint,
        abi: entryPoint07Abi,
        functionName: 'getNonce',
        args: [account, 0n],
      }),
    accountController: (account) =>
      client.readContract({
        address: account,
        abi: controlled4337AccountAbi,
        functionName: 'controller',
      }),
    policy: readPolicy,
    allowances: readAllowances,
    async verifiedBinding() {
      const verification = await verifyLevel2Binding({
        ...generation,
        minPaymasterStake,
        reads: {
          getCode: (address) => client.getCode({ address }),
          factoryImplementation: (address) =>
            client.readContract({
              address,
              abi: controlled4337FactoryAbi,
              functionName: 'accountImplementation',
            }),
          async implementationPolicy(address) {
            const [entryPoint, expectedPaymaster, permit2, factory] = await Promise.all([
              client.readContract({
                address,
                abi: controlled4337AccountAbi,
                functionName: 'entryPoint',
              }),
              client.readContract({
                address,
                abi: controlled4337AccountAbi,
                functionName: 'expectedPaymaster',
              }),
              client.readContract({
                address,
                abi: controlled4337AccountAbi,
                functionName: 'permit2',
              }),
              client.readContract({
                address,
                abi: controlled4337AccountAbi,
                functionName: 'factory',
              }),
            ])
            return { entryPoint, expectedPaymaster, permit2, factory }
          },
          async paymasterPolicy(address) {
            const [entryPoint, verifyingSigner, info] = await Promise.all([
              client.readContract({
                address,
                abi: sponsoredPlanPaymasterAbi,
                functionName: 'entryPoint',
              }),
              client.readContract({
                address,
                abi: sponsoredPlanPaymasterAbi,
                functionName: 'verifyingSigner',
              }),
              client.readContract({
                address: generation.entryPoint,
                abi: entryPoint07Abi,
                functionName: 'getDepositInfo',
                args: [address],
              }),
            ])
            return { entryPoint, verifyingSigner, ...info }
          },
        },
      })
      if (!verification.ok || verification.deposit === 0n)
        throw new Error('SPONSOR_GENERATION_NOT_READY')
      return verification.binding
    },
    async evidence(record, txHash) {
      const { plan } = record
      if ((await client.getChainId()) !== plan.chainId) throw new Error('CHAIN_MISMATCH')
      const receipt = await client.getTransactionReceipt({ hash: txHash })
      const transaction = await client.getTransaction({ hash: txHash })
      if (
        transaction.blockHash !== receipt.blockHash ||
        receipt.transactionHash !== txHash ||
        transaction.hash !== txHash
      )
        throw new Error('TRANSACTION_MISMATCH')
      const [policy, allowance, spentLifetime, head] = await Promise.all([
        readPolicy(plan.spender, receipt.blockNumber),
        readAllowances(plan, receipt.blockNumber),
        client.readContract({
          address: plan.spender,
          abi: policyAbi,
          functionName: 'spentLifetime',
          blockNumber: receipt.blockNumber,
        }),
        client.getBlockNumber({ cacheTime: 0 }),
      ])
      const block = await client.getBlock({ blockNumber: receipt.blockNumber })
      if (block.hash !== receipt.blockHash) throw new Error('REORG_DETECTED')
      return {
        chainId: plan.chainId,
        txHash,
        blockHash: receipt.blockHash,
        confirmations: head - receipt.blockNumber + 1n,
        status: receipt.status,
        transaction: { to: transaction.to, input: transaction.input },
        logs: receipt.logs,
        readback: {
          blockHash: block.hash,
          policyHash: policy.hash,
          activated: policy.activated,
          paused: policy.paused,
          revoked: policy.revoked,
          spentLifetime,
          erc20Allowance: allowance.erc20,
          permit2Amount: allowance.amount,
          permit2Expiration: allowance.expiration,
          permit2Nonce: allowance.nonce,
        },
      }
    },
  }
}
