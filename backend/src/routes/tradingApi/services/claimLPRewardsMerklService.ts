/**
 * Claim LP Rewards Service - Merkl Integration
 *
 * Fetches user rewards from Merkl API and encodes Distributor.claim() transaction.
 * @see https://docs.merkl.xyz/integrate-merkl/app
 */

import { Contract } from '@ethersproject/contracts'
import type { ClaimLPRewardsRequest, ClaimLPRewardsResponse, TransactionRequest } from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { LPNotImplementedError } from './lpService.js'
import { getMerklApiBase, getMerklDistributorAddress } from '../config/merklConfig.js'
import { getLogger } from '../../../utils/logger.js'

/** Merkl Distributor ABI - claim(address[],address[],uint256[],bytes32[][]) */
const DISTRIBUTOR_CLAIM_ABI = [
  'function claim(address[] users, address[] tokens, uint256[] amounts, bytes32[][] proofs) external',
]

interface MerklRewardItem {
  token: { address: string }
  amount: string
  proofs: string[]
}

interface MerklChainRewards {
  chain?: { id?: number }
  rewards?: MerklRewardItem[]
}

/** Fetch user rewards from Merkl API */
async function fetchMerklRewards(
  walletAddress: string,
  chainId: number,
  tokenFilter?: string[]
): Promise<MerklRewardItem[]> {
  const base = getMerklApiBase()
  const url = `${base}/v4/users/${walletAddress}/rewards?chainId=${chainId}`
  const headers: Record<string, string> = {}
  const apiKey = process.env.MERKL_API_KEY
  if (apiKey) {headers['X-API-Key'] = apiKey}

  const res = await fetch(url, { headers })
  if (!res.ok) {
    throw new LPNotImplementedError(
      'MERKL_API_ERROR',
      `Merkl API error: ${res.status} ${res.statusText}`
    )
  }

  const json = await res.json()
  const data = Array.isArray(json) ? json : json?.data
  if (!Array.isArray(data)) {
    return []
  }

  const allRewards: MerklRewardItem[] = []
  for (const item of data as MerklChainRewards[]) {
    if (item.chain?.id !== chainId) {continue}
    const rewards = item.rewards ?? []
    for (const r of rewards) {
      if (!r?.token?.address || !r.amount || !Array.isArray(r.proofs)) {continue}
      if (tokenFilter && tokenFilter.length > 0) {
        const addr = r.token.address.toLowerCase()
        if (!tokenFilter.some((t) => t.toLowerCase() === addr)) {continue}
      }
      allRewards.push(r)
    }
  }
  return allRewards
}

/** Encode Distributor.claim calldata */
function encodeClaimCalldata(
  distributorAddress: string,
  users: string[],
  tokens: string[],
  amounts: string[],
  proofs: string[][]
): string {
  const iface = new Contract(distributorAddress, DISTRIBUTOR_CLAIM_ABI).interface
  return iface.encodeFunctionData('claim', [users, tokens, amounts, proofs])
}

export async function claimLPRewardsMerkl(
  request: ClaimLPRewardsRequest
): Promise<ClaimLPRewardsResponse> {
  const walletAddress = request.walletAddress
  const chainId = request.chainId as number | undefined
  if (!walletAddress || !chainId) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'walletAddress and chainId are required for Merkl reward claiming'
    )
  }

  const distributor =
    (typeof request.distributor === 'object' && request.distributor != null && 'address' in request.distributor
      ? (request.distributor as { address?: string }).address
      : typeof request.distributor === 'string'
        ? request.distributor
        : null) ?? getMerklDistributorAddress(chainId)

  if (!distributor) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `Merkl Distributor not configured for chainId ${chainId}. Set MERKL_DISTRIBUTOR or use distributor in request.`
    )
  }

  const tokenFilter = request.tokens && request.tokens.length > 0 ? request.tokens : undefined
  const rewards = await fetchMerklRewards(walletAddress, chainId, tokenFilter)

  if (rewards.length === 0) {
    return {
      requestId: generateRequestId(),
      claim: undefined,
      gasFee: undefined,
    }
  }

  const users: string[] = []
  const tokens: string[] = []
  const amounts: string[] = []
  const proofs: string[][] = []

  for (const r of rewards) {
    users.push(walletAddress)
    tokens.push(r.token.address)
    amounts.push(String(r.amount))
    proofs.push(r.proofs.map((p) => (typeof p === 'string' ? p : String(p))))
  }

  const data = encodeClaimCalldata(distributor, users, tokens, amounts, proofs)

  const claimTx: TransactionRequest = {
    from: walletAddress,
    to: distributor,
    data,
    value: '0x0',
    chainId,
  }

  getLogger().info('claimLPRewardsMerkl encoded', { walletAddress, chainId, rewardCount: rewards.length })

  return {
    requestId: generateRequestId(),
    claim: claimTx,
  }
}
