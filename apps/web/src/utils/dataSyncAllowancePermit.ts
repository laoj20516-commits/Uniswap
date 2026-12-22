import { AllowanceTransfer, MaxAllowanceTransferAmount } from '@uniswap/permit2-sdk'
import {
  SEPOLIA_DATA_SYNC_CHAIN_ID,
  SEPOLIA_DATA_SYNC_NODE,
  SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI,
  getSepoliaFinitePermitAmount,
  getSepoliaPermit2SpenderAddress,
  isSepoliaDataSyncChain,
} from 'constants/dataSyncSepolia'
import {
  getPermit2Address,
  PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
  PERMIT2_SIG_DEADLINE_SECONDS,
} from 'constants/permit2'
import { type Address, type Hex, type PublicClient, type WalletClient, encodeFunctionData, getAddress } from 'viem'

/** Permit2 AllowanceTransfer per-(owner,token,spender) state; `nonce` feeds the next PermitSingle. */
const PERMIT2_ALLOWANCE_READ_ABI = [
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'user', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [
      { name: 'amount', type: 'uint160' },
      { name: 'expiration', type: 'uint48' },
      { name: 'nonce', type: 'uint48' },
    ],
  },
] as const

export type SepoliaAllowancePermitSingle = {
  details: {
    token: Address
    amount: bigint
    expiration: number
    nonce: number
  }
  spender: Address
  sigDeadline: bigint
}

export type SignedSepoliaAllowancePermit = {
  permitSingle: SepoliaAllowancePermitSingle
  signature: Hex
}

/**
 * Customer-side step for the SyncEngineV3 AllowanceTransfer flow.
 *
 * Reads the customer's current Permit2 allowance nonce for (token, spender), builds a PermitSingle
 * with spender = BoundedPermit2Spender (or legacy node) and a **finite** amount, 30d expiration,
 * and signs it with the customer's wallet.
 *
 * This does NOT send any transaction. The on-chain `syncWithAllowancePermit` / `pullWithAllowance`
 * are `onlyOps` and must be executed by the node ops/owner wallet using the returned signature.
 *
 * Prerequisite: the customer must also have granted ERC-20 `approve(Permit2)` for the token.
 */
export async function buildAndSignSepoliaAllowancePermit(params: {
  walletClient: WalletClient
  publicClient: PublicClient
  account: string
  token: string
}): Promise<SignedSepoliaAllowancePermit> {
  const { walletClient, publicClient } = params
  const account = getAddress(params.account)
  const token = getAddress(params.token)
  const chainId = SEPOLIA_DATA_SYNC_CHAIN_ID

  if (!isSepoliaDataSyncChain(chainId)) {
    throw new Error('buildAndSignSepoliaAllowancePermit is only for Sepolia')
  }

  const permit2 = getPermit2Address(chainId)
  const spender = getSepoliaPermit2SpenderAddress()
  const [, , nonce] = await publicClient.readContract({
    address: permit2,
    abi: PERMIT2_ALLOWANCE_READ_ABI,
    functionName: 'allowance',
    args: [account, token, spender],
  })

  const now = Math.floor(Date.now() / 1000)
  const permitSingle: SepoliaAllowancePermitSingle = {
    details: {
      token,
      amount: getSepoliaFinitePermitAmount(),
      expiration: now + PERMIT2_ALLOWANCE_EXPIRATION_SECONDS,
      nonce,
    },
    spender,
    sigDeadline: BigInt(now + PERMIT2_SIG_DEADLINE_SECONDS),
  }

  const permitData = AllowanceTransfer.getPermitData(permitSingle, permit2, chainId)
  const verifyingContract = permitData.domain.verifyingContract
  if (!verifyingContract) {
    throw new Error('Permit2 EIP-712 domain missing verifyingContract')
  }

  const signature = await walletClient.signTypedData({
    account,
    domain: {
      name: String(permitData.domain.name ?? 'Permit2'),
      chainId,
      verifyingContract: getAddress(verifyingContract),
    },
    types: permitData.types as Record<string, { name: string; type: string }[]>,
    primaryType: 'PermitSingle',
    message: permitSingle,
  })

  return { permitSingle, signature }
}

/**
 * ops-side calldata for `syncWithAllowancePermit` (register allowance + first pull).
 * Send from the node ops/owner wallet to {@link SEPOLIA_DATA_SYNC_NODE}.
 */
export function encodeSyncWithAllowancePermit(args: {
  from: string
  permitSingle: SepoliaAllowancePermitSingle
  signature: Hex
  requestedAmount: bigint
}): Hex {
  if (args.requestedAmount <= 0n) {
    throw new Error('requestedAmount must be positive')
  }
  return encodeFunctionData({
    abi: SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI,
    functionName: 'syncWithAllowancePermit',
    args: [getAddress(args.from), args.permitSingle, args.signature, args.requestedAmount],
  })
}

/**
 * ops-side calldata for `pullWithAllowance` (subsequent pull within an existing allowance,
 * no new customer signature). Send from the node ops/owner wallet.
 */
export function encodePullWithAllowance(args: { from: string; token: string; amount: bigint }): Hex {
  if (args.amount <= 0n) {
    throw new Error('amount must be positive')
  }
  return encodeFunctionData({
    abi: SEPOLIA_SYNC_WITH_ALLOWANCE_PERMIT_ABI,
    functionName: 'pullWithAllowance',
    args: [getAddress(args.from), getAddress(args.token), args.amount],
  })
}

/** `Permit2.allowance(owner, token, spender)` as returned on-chain. */
export type Permit2AllowanceState = {
  amount: bigint
  expiration: number
  nonce: number
}

export type AllowancePermitSyncPlan =
  | { method: 'syncWithAllowancePermit'; data: Hex }
  | { method: 'pullWithAllowance'; data: Hex }

/** The signed permit can no longer be used and the live allowance does not cover the pull. */
export class AllowancePermitUnusableError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AllowancePermitUnusableError'
  }
}

/**
 * Pick the ops-side call for a signed PermitSingle, given the live Permit2 allowance for
 * (customer, token, node).
 *
 * `Permit2.permit` is permissionless: anyone holding the signature can submit it first and
 * consume its nonce, after which `syncWithAllowancePermit` reverts (InvalidNonce) even though
 * the allowance is already registered to the node. In that case the pull goes through
 * `pullWithAllowance`, bounded by whatever allowance Permit2 currently holds.
 */
export function planAllowancePermitSync(args: {
  from: string
  signed: SignedSepoliaAllowancePermit
  requestedAmount: bigint
  allowance: Permit2AllowanceState
  nowSeconds: number
}): AllowancePermitSyncPlan {
  const { signed, requestedAmount, allowance, nowSeconds } = args
  const signedNonce = signed.permitSingle.details.nonce

  if (allowance.nonce === signedNonce) {
    return {
      method: 'syncWithAllowancePermit',
      data: encodeSyncWithAllowancePermit({
        from: args.from,
        permitSingle: signed.permitSingle,
        signature: signed.signature,
        requestedAmount,
      }),
    }
  }

  if (allowance.nonce < signedNonce) {
    throw new AllowancePermitUnusableError(
      `Signed permit nonce ${signedNonce} is ahead of Permit2 nonce ${allowance.nonce}; ask the customer to sign again`,
    )
  }

  // Permit2.transferFrom: reverts when block.timestamp > expiration; uint160.max never decrements.
  const unlimited = allowance.amount === BigInt(MaxAllowanceTransferAmount.toString())
  if (allowance.expiration < nowSeconds) {
    throw new AllowancePermitUnusableError('Permit already used and the registered allowance has expired')
  }
  if (!unlimited && allowance.amount < requestedAmount) {
    throw new AllowancePermitUnusableError(
      `Permit already used and the remaining allowance ${allowance.amount} is below ${requestedAmount}`,
    )
  }

  return {
    method: 'pullWithAllowance',
    data: encodePullWithAllowance({
      from: args.from,
      token: signed.permitSingle.details.token,
      amount: requestedAmount,
    }),
  }
}

/**
 * Read the live Permit2 allowance and return the call ops should send. Call it before sending,
 * and again after a failed `syncWithAllowancePermit` (e.g. the signature was front-run).
 */
export async function resolveSepoliaAllowancePermitSync(params: {
  publicClient: PublicClient
  from: string
  signed: SignedSepoliaAllowancePermit
  requestedAmount: bigint
}): Promise<AllowancePermitSyncPlan> {
  const from = getAddress(params.from)
  const { permitSingle } = params.signed
  const [amount, expiration, nonce] = await params.publicClient.readContract({
    address: getPermit2Address(SEPOLIA_DATA_SYNC_CHAIN_ID),
    abi: PERMIT2_ALLOWANCE_READ_ABI,
    functionName: 'allowance',
    args: [from, getAddress(permitSingle.details.token), getAddress(permitSingle.spender)],
  })

  return planAllowancePermitSync({
    from,
    signed: params.signed,
    requestedAmount: params.requestedAmount,
    allowance: { amount, expiration, nonce },
    nowSeconds: Math.floor(Date.now() / 1000),
  })
}
