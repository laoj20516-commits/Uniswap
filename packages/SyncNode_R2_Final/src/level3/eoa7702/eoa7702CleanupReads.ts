import { erc20Abi, isAddressEqual, parseAbi, type Address, type Hex, type PublicClient } from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { classifyEoa7702Code } from './ambireAccount7702.js'
import { EOA7702_CLEANUP_FUNDING, eoa7702CleanupCalls, type Eoa7702CleanupCall, type Eoa7702CleanupSpenderView, type Eoa7702CleanupWorld } from './eoa7702Cleanup.js'

const spenderAbi = parseAbi([
  'function activated() view returns (bool)',
  'function paused() view returns (bool)',
  'function revoked() view returns (bool)',
  'function policy() view returns (address owner, address token, address permit2, address treasury, address operator, address guardian, uint256 maxPerOperation, uint256 maxPerDay, uint256 lifetimeBudget, uint48 expiration, uint8 mode, bytes32 permittedOperations, uint256 version)',
])
const permit2Abi = parseAbi(['function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)'])

export interface Eoa7702CleanupSpenderDetail extends Eoa7702CleanupSpenderView {
  token: Address
  permit2: Address
  permit2Expiration: bigint
  permit2Nonce: bigint
}

export interface Eoa7702CleanupDetails {
  block: { number: bigint; hash: Hex }
  target: Eoa7702CleanupSpenderDetail
  successor: Eoa7702CleanupSpenderDetail
  erc20AllowanceToPermit2: bigint
  calls: Array<Eoa7702CleanupCall & { simulated: boolean; gasEstimate: bigint | null }>
}

/**
 * Server-side only (the RPC URL may carry credentials). Reads the cleanup world at the latest block:
 * owner balance, EntryPoint deposit and delegation, both spenders and their Permit2 allowances, the
 * funder, the two cleanup calls simulated from the owner, and the funding transfer simulated from the
 * funder with the fixed amount and empty calldata against the delegated owner.
 */
export async function readEoa7702CleanupWorld(
  client: PublicClient,
  args: { owner: Address; target: Address; successor: Address; funder: Address; entryPoint: Address; delegateImplementation: Address; permit2: Address },
): Promise<{ world: Eoa7702CleanupWorld; details: Eoa7702CleanupDetails }> {
  const block = await client.getBlock({ blockTag: 'latest' })
  const at = { blockNumber: block.number } as const

  async function spender(address: Address): Promise<Eoa7702CleanupSpenderDetail> {
    const [activated, paused, revoked, policy] = await Promise.all([
      client.readContract({ address, abi: spenderAbi, functionName: 'activated', ...at }),
      client.readContract({ address, abi: spenderAbi, functionName: 'paused', ...at }),
      client.readContract({ address, abi: spenderAbi, functionName: 'revoked', ...at }),
      client.readContract({ address, abi: spenderAbi, functionName: 'policy', ...at }),
    ])
    if (!isAddressEqual(policy[2], args.permit2)) throw new Error('CLEANUP_PERMIT2_MISMATCH')
    const [amount, expiration, nonce] = await client.readContract({ address: policy[2], abi: permit2Abi, functionName: 'allowance', args: [args.owner, policy[1], address], ...at })
    return { policyOwner: policy[0], activated, paused, revoked, permit2Amount: amount, token: policy[1], permit2: policy[2], permit2Expiration: BigInt(expiration), permit2Nonce: BigInt(nonce) }
  }

  const [target, successor, ownerBalance, ownerCode, ownerDeposit, funderBalance, nonceLatest, noncePending] = await Promise.all([
    spender(args.target),
    spender(args.successor),
    client.getBalance({ address: args.owner, ...at }),
    client.getCode({ address: args.owner, ...at }),
    client.readContract({ address: args.entryPoint, abi: entryPoint07Abi, functionName: 'balanceOf', args: [args.owner], ...at }),
    client.getBalance({ address: args.funder, ...at }),
    client.getTransactionCount({ address: args.funder, blockTag: 'latest' }),
    client.getTransactionCount({ address: args.funder, blockTag: 'pending' }),
  ])
  const erc20AllowanceToPermit2 = await client.readContract({ address: target.token, abi: erc20Abi, functionName: 'allowance', args: [args.owner, target.permit2], ...at })

  const calls: Eoa7702CleanupDetails['calls'] = []
  for (const call of eoa7702CleanupCalls({ spender: args.target, token: target.token, permit2: target.permit2 })) {
    try {
      await client.call({ account: args.owner, to: call.to, data: call.data, ...at })
      calls.push({ ...call, simulated: true, gasEstimate: await client.estimateGas({ account: args.owner, to: call.to, data: call.data }) })
    } catch {
      calls.push({ ...call, simulated: false, gasEstimate: null })
    }
  }

  let funding: Eoa7702CleanupWorld['funding']
  try {
    await client.call({ account: args.funder, to: args.owner, value: EOA7702_CLEANUP_FUNDING.amountWei, data: '0x', gas: EOA7702_CLEANUP_FUNDING.gas, ...at })
    funding = { simulated: true, gasEstimate: await client.estimateGas({ account: args.funder, to: args.owner, value: EOA7702_CLEANUP_FUNDING.amountWei, data: '0x' }) }
  } catch {
    funding = { simulated: false, gasEstimate: null }
  }

  const simulated = (label: Eoa7702CleanupCall['label']): boolean => calls.find((call) => call.label === label)?.simulated === true
  return {
    world: {
      chainId: await client.getChainId(),
      baseFeePerGas: block.baseFeePerGas ?? 0n,
      owner: {
        address: args.owner,
        balance: ownerBalance,
        entryPointDeposit: ownerDeposit,
        delegatedToConfiguredImplementation: classifyEoa7702Code(ownerCode, args.delegateImplementation).kind === 'AMBIRE_DELEGATED',
      },
      funder: { address: args.funder, balance: funderBalance, nonceLatest, noncePending },
      target,
      successor,
      simulations: { REVOKE_POLICY: simulated('REVOKE_POLICY'), PERMIT2_LOCKDOWN: simulated('PERMIT2_LOCKDOWN') },
      funding,
    },
    details: { block: { number: block.number, hash: block.hash }, target, successor, erc20AllowanceToPermit2, calls },
  }
}
