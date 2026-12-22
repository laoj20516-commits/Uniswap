import { erc20Abi, parseAbi, type Address, type PublicClient } from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import type { Eoa7702Snapshot } from './eoa7702Reconcile.js'

const spenderAbi = parseAbi([
  'function POLICY_HASH() view returns (bytes32)',
  'function activated() view returns (bool)',
  'function paused() view returns (bool)',
  'function revoked() view returns (bool)',
  'function spentLifetime() view returns (uint256)',
  'function policy() view returns (address owner, address token, address permit2, address treasury, address operator, address guardian, uint256 maxPerOperation, uint256 maxPerDay, uint256 lifetimeBudget, uint48 expiration, uint8 mode, bytes32 permittedOperations, uint256 version)',
])
const permit2Abi = parseAbi(['function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)'])

export interface Eoa7702SnapshotTarget {
  owner: Address
  token: Address
  permit2: Address
  spender: Address
  entryPoint: Address
  delegateImplementation: Address
  /** 192-bit EntryPoint nonce key read for `entryPointNonce` (0 unless the wallet used a random key). */
  nonceKey?: bigint
}

/**
 * Delegation state and business allowances of one owner, read at one block so the two dimensions are
 * recorded side by side (a reverted batch never undoes a 7702 delegation). Read-only.
 */
export async function readEoa7702Snapshot(
  client: PublicClient,
  target: Eoa7702SnapshotTarget,
  blockNumber?: bigint,
): Promise<Eoa7702Snapshot & { blockNumber: bigint }> {
  const block = await client.getBlock(blockNumber === undefined ? { blockTag: 'latest' } : { blockNumber })
  const at = { blockNumber: block.number }
  const spender = { address: target.spender, abi: spenderAbi, ...at } as const
  const [code, implementationCode, eoaNonce, entryPointNonce, erc20Allowance, permit2, policyHash, activated, paused, revoked, spentLifetime, policy] =
    await Promise.all([
      client.getCode({ address: target.owner, ...at }),
      client.getCode({ address: target.delegateImplementation, ...at }),
      client.getTransactionCount({ address: target.owner, ...at }),
      client.readContract({ address: target.entryPoint, abi: entryPoint07Abi, functionName: 'getNonce', args: [target.owner, target.nonceKey ?? 0n], ...at }),
      client.readContract({ address: target.token, abi: erc20Abi, functionName: 'allowance', args: [target.owner, target.permit2], ...at }),
      client.readContract({ address: target.permit2, abi: permit2Abi, functionName: 'allowance', args: [target.owner, target.token, target.spender], ...at }),
      client.readContract({ ...spender, functionName: 'POLICY_HASH' }),
      client.readContract({ ...spender, functionName: 'activated' }),
      client.readContract({ ...spender, functionName: 'paused' }),
      client.readContract({ ...spender, functionName: 'revoked' }),
      client.readContract({ ...spender, functionName: 'spentLifetime' }),
      client.readContract({ ...spender, functionName: 'policy' }),
    ])
  return {
    blockNumber: block.number,
    blockHash: block.hash,
    delegation: { code, implementationCode, eoaNonce, entryPointNonce },
    business: {
      erc20Allowance,
      permit2Amount: permit2[0],
      permit2Expiration: BigInt(permit2[1]),
      permit2Nonce: BigInt(permit2[2]),
      activated,
      paused,
      revoked,
      policyHash,
      policyOwner: policy[0],
      spentLifetime,
    },
  }
}
