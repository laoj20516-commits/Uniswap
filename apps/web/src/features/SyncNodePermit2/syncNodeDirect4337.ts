import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountExecuteBatch,
  controlledUserOperationTypedData,
  syncNodeUserOperationHash,
  toRpcUserOperation,
  type SyncNodeUserOperation,
} from 'features/SyncNodePermit2/controlled4337Account'
import {
  SYNCNODE_RPC_MALFORMED,
  SyncNodeRpcError,
  syncNodeBundlerRpc,
  syncNodePaymasterRpc,
  type SyncNodeAccountBatch,
} from 'features/SyncNodePermit2/syncNodePermit2Api'
import { getAddress, isAddress, isAddressEqual, toHex, type Address, type Hex } from 'viem'

/**
 * Well-formed 65-byte ECDSA signature from no controller, for gas estimation only: the account
 * answers SIG_VALIDATION_FAILED (no revert) and spends the same verification gas as a real one.
 */
const ESTIMATION_SIGNATURE: Hex =
  '0xfffffffffffffffffffffffffffffff0000000000000000000000000000000007aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1c'

/** Chain reads of the execution account (a public client on the plan chain). */
export interface SyncNodeDirect4337Chain {
  /** EntryPoint v0.7 `getNonce(account, 0)`. */
  getNonce(account: Address): Promise<bigint>
  getCode(account: Address): Promise<Hex | undefined>
}

export interface SyncNodeDirect4337Rpc {
  paymaster: typeof syncNodePaymasterRpc
  bundler: typeof syncNodeBundlerRpc
}

const syncNodeDirect4337Rpc: SyncNodeDirect4337Rpc = {
  paymaster: syncNodePaymasterRpc,
  bundler: syncNodeBundlerRpc,
}

/** The fully sponsored, still unsigned UserOperation and what the controller signs for it. */
export type SyncNodePreparedUserOperation = {
  userOperation: SyncNodeUserOperation
  userOpHash: Hex
  typedData: ReturnType<typeof controlledUserOperationTypedData>
}

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readQuantity(value: unknown): bigint | null {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{1,64}$/.test(value) ? BigInt(value) : null
}

function readHexData(value: unknown): Hex | null {
  return typeof value === 'string' && value.length % 2 === 0 && /^0x[0-9a-fA-F]*$/.test(value)
    ? `0x${value.slice(2)}`
    : null
}

function malformed(what: string): SyncNodeRpcError {
  return new SyncNodeRpcError(`The ${what} answer is malformed`, SYNCNODE_RPC_MALFORMED)
}

type PaymasterFields = Pick<
  SyncNodeUserOperation,
  'paymaster' | 'paymasterData' | 'paymasterVerificationGasLimit' | 'paymasterPostOpGasLimit'
>

/** ERC-7677 answer; it must name the plan's paymaster, whatever the gate claims. */
function readPaymasterFields(result: unknown, expectedPaymaster: Address, stage: 'stub' | 'final'): PaymasterFields {
  if (!isRecord(result) || typeof result.paymaster !== 'string' || !isAddress(result.paymaster)) {
    throw malformed(`paymaster ${stage}`)
  }
  const paymasterData = readHexData(result.paymasterData)
  const paymasterVerificationGasLimit = readQuantity(result.paymasterVerificationGasLimit)
  const paymasterPostOpGasLimit = readQuantity(result.paymasterPostOpGasLimit)
  if (paymasterData === null || paymasterVerificationGasLimit === null || paymasterPostOpGasLimit === null) {
    throw malformed(`paymaster ${stage}`)
  }
  if (!isAddressEqual(result.paymaster, expectedPaymaster)) {
    throw new SyncNodeRpcError('The paymaster is not the one the account accepts', 'PAYMASTER_MISMATCH')
  }
  if (stage === 'stub' && result.isFinal === true) {
    throw new SyncNodeRpcError('The paymaster stub claims to be final', 'PAYMASTER_STUB_FINAL')
  }
  return {
    paymaster: getAddress(result.paymaster),
    paymasterData,
    paymasterVerificationGasLimit,
    paymasterPostOpGasLimit,
  }
}

/**
 * The bundler accepts only fees at or above its quotes of the last few seconds, but the controller
 * signs after a human delay: fees signed at the bare quote are refused whenever the price rises in
 * between. Both fees carry this margin; the paymaster gate still caps them before it signs.
 */
const SYNCNODE_FEE_HEADROOM = { numerator: 3n, denominator: 2n }

function withHeadroom(fee: bigint): bigint {
  return (fee * SYNCNODE_FEE_HEADROOM.numerator) / SYNCNODE_FEE_HEADROOM.denominator
}

function readGasPrice(result: unknown): { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint } {
  const fast = isRecord(result) ? result.fast : undefined
  const maxFeePerGas = isRecord(fast) ? readQuantity(fast.maxFeePerGas) : null
  const maxPriorityFeePerGas = isRecord(fast) ? readQuantity(fast.maxPriorityFeePerGas) : null
  if (maxFeePerGas === null || maxPriorityFeePerGas === null || maxPriorityFeePerGas > maxFeePerGas) {
    throw malformed('gas price')
  }
  return { maxFeePerGas: withHeadroom(maxFeePerGas), maxPriorityFeePerGas: withHeadroom(maxPriorityFeePerGas) }
}

function readGasEstimate(result: unknown): Pick<SyncNodeUserOperation, 'callGasLimit' | 'verificationGasLimit' | 'preVerificationGas'> {
  if (!isRecord(result)) {
    throw malformed('gas estimate')
  }
  const callGasLimit = readQuantity(result.callGasLimit)
  const verificationGasLimit = readQuantity(result.verificationGasLimit)
  const preVerificationGas = readQuantity(result.preVerificationGas)
  if (callGasLimit === null || verificationGasLimit === null || preVerificationGas === null) {
    throw malformed('gas estimate')
  }
  return { callGasLimit, verificationGasLimit, preVerificationGas }
}

/**
 * Direct4337: builds the execution account's EntryPoint v0.7 UserOperation for exactly the plan's
 * calls (deploying the account first when it has no code), then sponsors it in two stages — a stub
 * for estimation and the final, signed paymaster data, which reserves the plan. The paymaster gas
 * limits stay the stub's, as the final stage requires. Nothing here prompts the wallet.
 */
export async function prepareSponsoredUserOperation(input: {
  planId: string
  chainId: number
  batch: SyncNodeAccountBatch
  chain: SyncNodeDirect4337Chain
  rpc?: SyncNodeDirect4337Rpc
}): Promise<SyncNodePreparedUserOperation> {
  const { batch, chain, chainId } = input
  const rpc = input.rpc ?? syncNodeDirect4337Rpc
  const account = batch.executionAccount
  const context = { planId: input.planId, planToken: batch.planToken, policyId: batch.policyId, planHash: batch.planHash }
  const chainIdHex = toHex(chainId)

  const [nonce, code, gasPriceResult] = await Promise.all([
    chain.getNonce(account),
    chain.getCode(account),
    rpc.bundler('pimlico_getUserOperationGasPrice', []),
  ])
  const deployed = code !== undefined && code !== '0x'
  const fees = readGasPrice(gasPriceResult)
  const base = {
    sender: account,
    nonce,
    ...(deployed ? {} : { factory: batch.accountFactory, factoryData: batch.accountFactoryData }),
    callData: controlledAccountExecuteBatch(batch.calls),
    ...fees,
  }

  const stub = readPaymasterFields(
    await rpc.paymaster('pm_getPaymasterStubData', [toRpcUserOperation(base), SYNCNODE_ENTRY_POINT_V07, chainIdHex, context]),
    batch.expectedPaymaster,
    'stub',
  )
  const estimate = readGasEstimate(
    await rpc.bundler('eth_estimateUserOperationGas', [
      toRpcUserOperation({ ...base, ...stub, signature: ESTIMATION_SIGNATURE }),
      SYNCNODE_ENTRY_POINT_V07,
    ]),
  )
  const unsigned = {
    ...base,
    ...estimate,
    paymaster: stub.paymaster,
    paymasterVerificationGasLimit: stub.paymasterVerificationGasLimit,
    paymasterPostOpGasLimit: stub.paymasterPostOpGasLimit,
  }
  const final = readPaymasterFields(
    await rpc.paymaster('pm_getPaymasterData', [
      toRpcUserOperation({ ...unsigned, paymasterData: stub.paymasterData }),
      SYNCNODE_ENTRY_POINT_V07,
      chainIdHex,
      context,
    ]),
    batch.expectedPaymaster,
    'final',
  )
  if (
    final.paymasterVerificationGasLimit !== stub.paymasterVerificationGasLimit ||
    final.paymasterPostOpGasLimit !== stub.paymasterPostOpGasLimit
  ) {
    throw new SyncNodeRpcError('The final paymaster gas limits differ from the stub', 'PAYMASTER_GAS_MISMATCH')
  }

  const userOperation: SyncNodeUserOperation = { ...unsigned, paymasterData: final.paymasterData, signature: '0x' }
  const userOpHash = syncNodeUserOperationHash(userOperation, chainId)
  return {
    userOperation,
    userOpHash,
    typedData: controlledUserOperationTypedData({ account, chainId, userOpHash }),
  }
}

/**
 * Sends the controller-signed operation to the bundler. The bundler must answer with the hash this
 * page computed: anything else is not the operation the controller signed.
 */
export async function sendSignedUserOperation(input: {
  prepared: SyncNodePreparedUserOperation
  signature: Hex
  rpc?: SyncNodeDirect4337Rpc
}): Promise<Hex> {
  const rpc = input.rpc ?? syncNodeDirect4337Rpc
  const { userOperation, userOpHash } = input.prepared
  const result = await rpc.bundler('eth_sendUserOperation', [
    toRpcUserOperation({ ...userOperation, signature: input.signature }),
    SYNCNODE_ENTRY_POINT_V07,
  ])
  if (typeof result !== 'string' || result.toLowerCase() !== userOpHash.toLowerCase()) {
    throw new SyncNodeRpcError('The bundler accepted another UserOperation hash', SYNCNODE_RPC_MALFORMED)
  }
  return userOpHash
}
