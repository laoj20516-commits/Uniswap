/**
 * Local dev only: fund connected EOAs on loopback Anvil (production parity — real eth_getBalance,
 * not synthetic Portfolio rows). Mirrors `apps/web/src/test-fixtures/anvil/testWallet.ts` setBalance path.
 */
import { getAddress, isAddress, parseEther, type Address } from 'viem'
import { clearCacheKeysByPattern } from '../graphql/utils/graphQLcache.js'
import { getLogger } from '../utils/logger.js'
import { isLoopbackRpcUrl } from '../utils/localAnvilExclusiveRpc.js'
import { getOrderedRpcUrls } from '../utils/rpcConfig.js'
import { warmupAnvilConnectRpcForOwner } from '../routes/tradingApi/services/anvilConnectRpcWarmupOnStartup.js'

const MAINNET_CHAIN_ID = 1
const DEFAULT_FUND_ETH = '10000'
const MIN_FUNDED_WEI = parseEther('1')

export function isLocalAnvilDevFundEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false
  }
  if (process.env.LOCAL_ANVIL_DEV_FUND_ENABLED === '0' || process.env.LOCAL_ANVIL_DEV_FUND_ENABLED === 'false') {
    return false
  }
  return (
    process.env.REACT_APP_LOCAL_ANVIL_FORK === 'true' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === '1' ||
    process.env.AUTO_START_LOCAL_RPC_CHAIN === 'true'
  )
}

function resolveMainnetLoopbackRpcUrl(): string | null {
  const primary = getOrderedRpcUrls(MAINNET_CHAIN_ID)[0]
  if (primary && isLoopbackRpcUrl(primary)) {
    return primary
  }
  const explicit =
    process.env.RPC_LOCAL_NODE_URL?.trim() ||
    process.env.REACT_APP_LOCAL_ANVIL_RPC_1?.trim() ||
    process.env.ANVIL_RPC_URL?.trim()
  if (explicit && isLoopbackRpcUrl(explicit)) {
    return explicit
  }
  return null
}

function resolveFundAmountEth(): string {
  const raw =
    process.env.ANVIL_FUND_AMOUNT_ETH?.trim() ||
    process.env.REACT_APP_ANVIL_FUND_AMOUNT_ETH?.trim() ||
    DEFAULT_FUND_ETH
  return raw
}

async function anvilRpc(rpcUrl: string, method: string, params: unknown[]): Promise<unknown> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30_000),
  })
  const json = (await res.json()) as { result?: unknown; error?: { message?: string } }
  if (json.error) {
    throw new Error(`${method} failed: ${json.error.message ?? 'unknown'}`)
  }
  return json.result
}

async function getNativeBalanceWei(rpcUrl: string, address: Address): Promise<bigint> {
  const raw = (await anvilRpc(rpcUrl, 'eth_getBalance', [address, 'latest'])) as string
  if (!raw || raw === '0x') {
    return 0n
  }
  return BigInt(raw)
}

function invalidatePortfoliosCacheForOwner(ownerAddress: string): number {
  const normalized = ownerAddress.toLowerCase()
  return clearCacheKeysByPattern(`portfolios:ownerAddresses:*${normalized}*`)
}

export type FundLocalAnvilWalletResult = {
  address: Address
  rpcUrl: string
  funded: boolean
  skippedAlreadyFunded: boolean
  balanceWei: string
  portfoliosCacheKeysCleared: number
}

/**
 * Idempotent: skips when balance already >= 1 ETH. Clears portfolios GraphQL cache so tokenBalances
 * re-probes eth_getBalance after funding (avoids 30m stale empty cache).
 */
export async function fundLocalAnvilWallet(rawAddress: string): Promise<FundLocalAnvilWalletResult> {
  if (!isLocalAnvilDevFundEnabled()) {
    throw new Error('Local Anvil wallet funding is disabled (production or LOCAL_ANVIL_DEV_FUND_ENABLED=0)')
  }
  if (!isAddress(rawAddress)) {
    throw new Error(`Invalid EVM address: ${rawAddress}`)
  }
  const address = getAddress(rawAddress)
  const rpcUrl = resolveMainnetLoopbackRpcUrl()
  if (!rpcUrl) {
    throw new Error(
      'No loopback Anvil RPC for mainnet (set REACT_APP_LOCAL_ANVIL_FORK=true and start anvil on :8545)',
    )
  }

  const existingWei = await getNativeBalanceWei(rpcUrl, address)
  if (existingWei >= MIN_FUNDED_WEI) {
    const cleared = invalidatePortfoliosCacheForOwner(address)
    await warmupAnvilConnectRpcForOwner(address).catch((error) => {
      getLogger().debug('fundLocalAnvilWallet: connect RPC warmup skipped', {
        address,
        error: error instanceof Error ? error.message : String(error),
      })
    })
    return {
      address,
      rpcUrl,
      funded: false,
      skippedAlreadyFunded: true,
      balanceWei: existingWei.toString(),
      portfoliosCacheKeysCleared: cleared,
    }
  }

  const amountEth = resolveFundAmountEth()
  const wei = parseEther(amountEth)
  const balanceHex = `0x${wei.toString(16)}`

  await anvilRpc(rpcUrl, 'anvil_impersonateAccount', [address])
  await anvilRpc(rpcUrl, 'anvil_setBalance', [address, balanceHex])

  const balanceWei = await getNativeBalanceWei(rpcUrl, address)
  const cleared = invalidatePortfoliosCacheForOwner(address)

  await warmupAnvilConnectRpcForOwner(address).catch((error) => {
    getLogger().debug('fundLocalAnvilWallet: connect RPC warmup failed (non-critical)', {
      address,
      error: error instanceof Error ? error.message : String(error),
    })
  })

  getLogger().info('fundLocalAnvilWallet: funded Anvil test wallet', {
    address,
    rpcUrl,
    amountEth,
    balanceWei: balanceWei.toString(),
    portfoliosCacheKeysCleared: cleared,
  })

  return {
    address,
    rpcUrl,
    funded: true,
    skippedAlreadyFunded: false,
    balanceWei: balanceWei.toString(),
    portfoliosCacheKeysCleared: cleared,
  }
}
