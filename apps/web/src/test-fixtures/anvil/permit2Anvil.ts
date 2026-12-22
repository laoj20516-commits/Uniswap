import type { Address } from 'viem'
import { MaxUint160, MaxUint256 } from '@uniswap/permit2-sdk'
import { erc20Abi, getAddress, maxUint256, parseEther } from 'viem'
import { mainnet } from 'viem/chains'
import { encodePermit2ApproveCalldata } from 'utilities/src/calldata/encodePermit2ApproveCalldata'
import { createAnvilRpcClientForUrl } from 'playwright/anvil/utils'

/** Cypress / `@uniswap/permit2-sdk` parity — ethers `BigNumber` → viem `bigint` at the Anvil boundary. */
export type Permit2E2EAllowanceAmount = bigint | { toString(): string }

function toPermit2E2EAllowanceBigint(amount: Permit2E2EAllowanceAmount): bigint {
  return typeof amount === 'bigint' ? amount : BigInt(amount.toString())
}

/** Same semantics as Cypress `MaxUint256` / `MaxUint160` assertions on fork. */
export const PERMIT2_E2E_MAX_UINT256 = toPermit2E2EAllowanceBigint(MaxUint256)
export const PERMIT2_E2E_MAX_UINT160 = toPermit2E2EAllowanceBigint(MaxUint160)

/** Mainnet Permit2 — must be EIP-55 checksummed for viem `writeContract`. */
const PERMIT2_ADDRESS = getAddress('0x000000000022d473030f116ddee9f6b43ac78ba3')
const UNIVERSAL_ROUTER_ADDRESS = '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af' as const

/** Tokens used by Swap E2E (ETH→USDC path touches WETH/USDC Permit2 slots on fork). */
const WETH_MAINNET = getAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')

export const ANVIL_E2E_PERMIT2_TOKENS = [
  WETH_MAINNET,
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  '0x6B175474E89094C44Da98b954EedeAC495271d0F',
  '0xdAC17F958D2ee523a2206206994597C13D831ec7',
] as const satisfies readonly Address[]

const wethDepositAbi = [
  {
    type: 'function',
    name: 'deposit',
    stateMutability: 'payable',
    inputs: [],
    outputs: [],
  },
] as const

const PERMIT2_APPROVE_ABI = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint160' },
      { name: 'expiration', type: 'uint48' },
    ],
    outputs: [],
  },
] as const

function createAnvilTestClient(rpcHttpUrl: string) {
  return createAnvilRpcClientForUrl(rpcHttpUrl)
}

/**
 * Cypress `hardhat.approval.setPermit2Allowance` equivalent on Anvil fork.
 * Uses viem test client (proper hex quantities) + selector `0x87517c45` from utilities calldata map.
 */
export async function setPermit2AllowanceOnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
  spender: Address = UNIVERSAL_ROUTER_ADDRESS,
  expiration = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60,
): Promise<void> {
  const maxUint160 = (1n << 160n) - 1n
  encodePermit2ApproveCalldata(token, spender, maxUint160, expiration)

  const client = createAnvilTestClient(rpcHttpUrl)
  await client.impersonateAccount({ address: owner })
  // Cypress hardhat.approval: ERC20 → Permit2 max allowance, then Permit2 → Universal Router slot.
  await client.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: 'approve',
    args: [PERMIT2_ADDRESS, maxUint256],
    account: owner,
    chain: mainnet,
  })
  await client.writeContract({
    address: PERMIT2_ADDRESS,
    abi: PERMIT2_APPROVE_ABI,
    functionName: 'approve',
    args: [token, spender, maxUint160, expiration],
    account: owner,
    chain: mainnet,
  })
}

/** Fund WETH on fork so UR / Permit2 `transferFrom(WETH)` simulations match ETH→token routes. */
const PERMIT2_ALLOWANCE_ABI = [
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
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

export async function getTokenAllowanceForPermit2OnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
): Promise<bigint> {
  const client = createAnvilTestClient(rpcHttpUrl)
  return client.readContract({
    address: token,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [owner, PERMIT2_ADDRESS],
  })
}

export async function getPermit2AllowanceOnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
  spender: Address = getAddress(UNIVERSAL_ROUTER_ADDRESS),
): Promise<{ amount: bigint; expiration: number }> {
  const client = createAnvilTestClient(rpcHttpUrl)
  const [amount, expiration] = await client.readContract({
    address: PERMIT2_ADDRESS,
    abi: PERMIT2_ALLOWANCE_ABI,
    functionName: 'allowance',
    args: [owner, token, spender],
  })
  return { amount, expiration: Number(expiration) }
}

export async function setTokenAllowanceForPermit2OnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
  amount: Permit2E2EAllowanceAmount = MaxUint256,
): Promise<void> {
  const allowance = toPermit2E2EAllowanceBigint(amount)
  const client = createAnvilTestClient(rpcHttpUrl)
  await client.impersonateAccount({ address: owner })
  await client.writeContract({
    address: token,
    abi: erc20Abi,
    functionName: 'approve',
    args: [PERMIT2_ADDRESS, allowance],
    account: owner,
    chain: mainnet,
  })
}

/** Cypress `approval.setTokenAllowanceForPermit2` with default max allowance. */
export async function setMaxTokenAllowanceForPermit2OnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
): Promise<void> {
  await setTokenAllowanceForPermit2OnAnvil(rpcHttpUrl, owner, token, MaxUint256)
}

/** Zero only Layer B (Permit2 → Universal Router). Does not touch ERC-20 → Permit2 (Layer A). */
export async function clearPermit2ToUrAllowanceOnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
  spender: Address = getAddress(UNIVERSAL_ROUTER_ADDRESS),
): Promise<void> {
  const client = createAnvilTestClient(rpcHttpUrl)
  await client.impersonateAccount({ address: owner })
  await client.writeContract({
    address: PERMIT2_ADDRESS,
    abi: PERMIT2_APPROVE_ABI,
    functionName: 'approve',
    args: [token, spender, 0n, 0],
    account: owner,
    chain: mainnet,
  })
}

/** Cypress-fresh wallet: no ERC-20 → Permit2 and no Permit2 → UR slot before full approval flow. */
export async function clearTokenAndPermit2ApprovalsOnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  token: Address,
  spender: Address = getAddress(UNIVERSAL_ROUTER_ADDRESS),
): Promise<void> {
  await setTokenAllowanceForPermit2OnAnvil(rpcHttpUrl, owner, token, 0n)
  await clearPermit2ToUrAllowanceOnAnvil(rpcHttpUrl, owner, token, spender)
}

export { PERMIT2_ADDRESS, UNIVERSAL_ROUTER_ADDRESS }

/** Fund WETH on fork so UR / Permit2 `transferFrom(WETH)` simulations match ETH→token routes. */
export async function depositWethOnAnvil(
  rpcHttpUrl: string,
  owner: Address,
  amountEth = '1',
): Promise<void> {
  const client = createAnvilTestClient(rpcHttpUrl)
  await client.impersonateAccount({ address: owner })
  await client.writeContract({
    address: WETH_MAINNET,
    abi: wethDepositAbi,
    functionName: 'deposit',
    args: [],
    value: parseEther(amountEth),
    account: owner,
    chain: mainnet,
  })
}
