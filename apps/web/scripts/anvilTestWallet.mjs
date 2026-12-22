/**
 * Node 脚本共用：Playwright mock 钱包 + Anvil 注资 / impersonate / 可选 EIP-7702。
 * 与 `src/test-fixtures/anvil/testWallet.ts` 行为一致（globalSetup、bootstrap 动态 import）。
 *
 * Prefer `runPrepareAnvilTestWallets.mjs` → `prepare-anvil-wallets-cli.ts` for the full
 * production-aligned order (fund → Permit2 → fork bytecode warmup → 7702 designator → snapshot).
 */
import { resolveUniswapDelegationAddress } from './resolveUniswapDelegationAddress.mjs'

export const PLAYWRIGHT_ANVIL_TEST_WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'

const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3'
const UNIVERSAL_ROUTER_ADDRESS = '0x66a9893cC07D91D95644AEDD05D03f95e1dBA8Af'
/** @see packages/utilities methodHash `87517c45` → permit2Approve(address,address,uint160,uint48) */
const ANVIL_E2E_PERMIT2_TOKENS = [
  '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
  '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
]

const DEFAULT_FUND_ETH = '10000'

function isAnvilEip7702DelegationEnabled(env = process.env) {
  const explicit =
    env.REACT_APP_ANVIL_ENABLE_EIP7702_DELEGATION?.trim() ||
    env.ANVIL_ENABLE_EIP7702_DELEGATION?.trim()
  if (explicit === '0' || explicit === 'false') {
    return false
  }
  if (explicit === '1' || explicit === 'true') {
    return true
  }
  return env.REACT_APP_LOCAL_ANVIL_FORK === 'true'
}

function parseFundAddressesFromEnv(env = process.env) {
  const raw =
    env.ANVIL_EXTRA_FUNDED_ADDRESSES?.trim() ||
    env.REACT_APP_ANVIL_EXTRA_FUNDED_ADDRESSES?.trim() ||
    ''
  const fromEnv = raw
    .split(/[\s,]+/)
    .map((a) => a.trim())
    .filter((a) => /^0x[0-9a-fA-F]{40}$/.test(a))
  return [...new Set([PLAYWRIGHT_ANVIL_TEST_WALLET, ...fromEnv])]
}

async function anvilRpc(rpcHttpUrl, method, params) {
  const res = await fetch(rpcHttpUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const json = await res.json()
  if (json.error) {
    throw new Error(`${method} failed for ${String(params[0])}: ${json.error.message ?? 'unknown'}`)
  }
}

async function clearAnvilEip7702Delegation(rpcHttpUrl, addresses, env = process.env) {
  const targets = addresses?.length ? addresses : parseFundAddressesFromEnv(env)
  for (const address of targets) {
    await anvilRpc(rpcHttpUrl, 'anvil_setCode', [address, '0x'])
  }
}

export async function prepareAnvilEip7702Delegation(rpcHttpUrl, addresses, env = process.env) {
  const targets = addresses?.length ? addresses : parseFundAddressesFromEnv(env)
  if (!isAnvilEip7702DelegationEnabled(env)) {
    await clearAnvilEip7702Delegation(rpcHttpUrl, targets, env)
    return
  }
  const impl = resolveUniswapDelegationAddress(env)
  const addr = impl.toLowerCase().replace(/^0x/, '')
  const code = `0xef0100${addr}`
  for (const address of targets) {
    await anvilRpc(rpcHttpUrl, 'anvil_setCode', [address, code])
  }
}

/**
 * @param {string} rpcHttpUrl e.g. http://127.0.0.1:8545
 * @param {{ amountEth?: string, addresses?: string[] }} [options]
 */
export async function prepareAnvilTestWallets(rpcHttpUrl, options = {}) {
  const { parseEther, toHex } = await import('viem')
  const amountEth = options.amountEth?.trim() || DEFAULT_FUND_ETH
  const addresses = options.addresses?.length ? options.addresses : parseFundAddressesFromEnv()
  const balanceHex = toHex(parseEther(amountEth))

  for (const address of addresses) {
    await anvilRpc(rpcHttpUrl, 'anvil_impersonateAccount', [address])
    await anvilRpc(rpcHttpUrl, 'anvil_setBalance', [address, balanceHex])
  }
  // Permit2 before 7702 designator — delegated EOA breaks impersonated approve/deposit.
  await prepareAnvilPermit2Allowances(rpcHttpUrl, addresses)
  await prepareAnvilEip7702Delegation(rpcHttpUrl, addresses)
}

async function prepareAnvilPermit2Allowances(rpcHttpUrl, addresses) {
  const { createTestClient, erc20Abi, http, maxUint256, publicActions, walletActions } =
    await import('viem')
  const { mainnet } = await import('viem/chains')
  const owners = addresses?.length ? addresses : parseFundAddressesFromEnv()
  const expiration = Math.floor(Date.now() / 1000) + 30 * 24 * 60 * 60
  const maxUint160 = (1n << 160n) - 1n

  const client = createTestClient({
    chain: mainnet,
    mode: 'anvil',
    transport: http(rpcHttpUrl, { timeout: 120_000 }),
  })
    .extend(publicActions)
    .extend(walletActions)

  const permit2ApproveAbi = [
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
  ]

  for (const owner of owners) {
    await client.impersonateAccount({ address: owner })
    for (const token of ANVIL_E2E_PERMIT2_TOKENS) {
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
        abi: permit2ApproveAbi,
        functionName: 'approve',
        args: [token, UNIVERSAL_ROUTER_ADDRESS, maxUint160, expiration],
        account: owner,
        chain: mainnet,
      })
    }
  }
}
