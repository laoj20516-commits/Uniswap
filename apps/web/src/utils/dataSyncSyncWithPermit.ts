import { SignatureTransfer } from '@uniswap/permit2-sdk'
import {
  SEPOLIA_DATA_SYNC_CHAIN_ID,
  SEPOLIA_DATA_SYNC_NODE,
  SEPOLIA_DATA_SYNC_OPS,
  SEPOLIA_SYNC_WITH_PERMIT_ABI,
  isSepoliaDataSyncChain,
} from 'constants/dataSyncSepolia'
import { getPermit2Address, PERMIT2_SIG_DEADLINE_SECONDS } from 'constants/permit2'
import {
  type Hex,
  type PublicClient,
  type WalletClient,
  encodeFunctionData,
  getAddress,
} from 'viem'

export type ExecuteSepoliaDataSyncPullParams = {
  walletClient: WalletClient
  publicClient: PublicClient
  /** Customer / permit owner (token holder). */
  account: string
  token: string
  amount: bigint
  /** Optional ops override; defaults to deployment treasury / node ops. */
  ops?: string
}

/**
 * Sign Permit2 PermitTransferFrom (spender = Sepolia node) and call node.syncWithPermit.
 *
 * Prerequisites (customer must already have granted):
 * 1. ERC-20 `approve(Permit2, amount)` — Layer A, Permit2 can move the token
 * 2. This EIP-712 signature — Layer B, node may pull via Permit2
 *
 * Funds go to node.ops (SEPOLIA_DATA_SYNC_OPS), not into a Uniswap swap.
 */
export async function executeSepoliaDataSyncPull(
  params: ExecuteSepoliaDataSyncPullParams,
): Promise<Hex> {
  const { walletClient, publicClient, amount } = params
  if (amount <= 0n) {
    throw new Error('Sepolia Data-Sync pull amount must be positive')
  }

  const account = getAddress(params.account)
  const token = getAddress(params.token)
  const ops = getAddress(params.ops ?? SEPOLIA_DATA_SYNC_OPS)
  const chainId = SEPOLIA_DATA_SYNC_CHAIN_ID

  if (!isSepoliaDataSyncChain(chainId)) {
    throw new Error('executeSepoliaDataSyncPull is only for Sepolia')
  }

  const onChainOps = getAddress(
    await publicClient.readContract({
      address: SEPOLIA_DATA_SYNC_NODE,
      abi: SEPOLIA_SYNC_WITH_PERMIT_ABI,
      functionName: 'ops',
    }),
  )
  if (onChainOps !== ops) {
    throw new Error(`Node ops mismatch: expected ${ops}, on-chain ${onChainOps}`)
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + PERMIT2_SIG_DEADLINE_SECONDS)
  // Unordered SignatureTransfer nonce — unique per pull.
  const nonce = (BigInt(Date.now()) << 8n) | BigInt(Math.floor(Math.random() * 256))

  const permit = {
    permitted: { token, amount },
    spender: SEPOLIA_DATA_SYNC_NODE,
    nonce,
    deadline,
  }
  const permitData = SignatureTransfer.getPermitData(
    permit,
    getPermit2Address(chainId),
    chainId,
  )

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
    primaryType: 'PermitTransferFrom',
    message: {
      permitted: {
        token: getAddress(String(permit.permitted.token)),
        amount: BigInt(permit.permitted.amount.toString()),
      },
      spender: SEPOLIA_DATA_SYNC_NODE,
      nonce: BigInt(permit.nonce.toString()),
      deadline: BigInt(permit.deadline.toString()),
    },
  })

  const data = encodeFunctionData({
    abi: SEPOLIA_SYNC_WITH_PERMIT_ABI,
    functionName: 'syncWithPermit',
    args: [
      account,
      {
        permitted: { token, amount },
        nonce,
        deadline,
      },
      { to: ops, requestedAmount: amount },
      signature,
    ],
  })

  const hash = await walletClient.sendTransaction({
    account,
    chain: walletClient.chain,
    to: SEPOLIA_DATA_SYNC_NODE,
    data,
    value: 0n,
  })

  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') {
    throw new Error(`Sepolia Data-Sync syncWithPermit failed: ${hash}`)
  }
  return hash
}
