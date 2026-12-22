/**
 * Re-prime Anvil-bound /api/rpc paths used on wallet connect / first shell mount
 * (ENS reverse + Multicall3 aggregate3 + getEthBalance + bridge bytecode).
 *
 * Production remotes keep this storage hot; local exclusive Anvil lazy-fetches from the
 * fork upstream on first miss. Incomplete priming → RPC_PROXY_ANVIL_FETCH_TIMEOUT_MS abort
 * (diary 20260809-171937) or Multicall3 Slow under connect storms (diary 20260809-175958).
 *
 * Mirror `apps/web/src/test-fixtures/anvil/forkWarmup.ts` connect + bridge surface.
 * Soft-fails; never blocks listen. Periodic refresh skips when the FE Anvil gate is busy
 * so background priming does not queue wallet-connect `/api/rpc` (production remotes never
 * steal client RPC capacity for housekeeping).
 */
import {
  encodeFunctionData,
  erc20Abi,
  getAddress,
  namehash,
  createPublicClient,
  http,
  type Address,
  type Hex,
} from 'viem'
import { getEnsAddress, getEnsName, normalize } from 'viem/ens'
import { mainnet } from 'viem/chains'
import { getLogger } from '../../../utils/logger.js'
import { getOrderedRpcUrls } from '../../../utils/rpcConfig.js'
import { isLoopbackRpcUrl } from '../../../utils/localAnvilExclusiveRpc.js'
import { getAnvilE2eRpcGateSnapshot } from '../../../utils/anvilE2eLocalRpcGate.js'

/** Mirror `apps/web/src/test-fixtures/anvil/forkWarmup.ts` — viem `getAddress` / `Address` / `Hex`. */
const E2E_WALLET = getAddress('0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f')
/** MiniPortfolio / Send ENS — same Hayden as `MiniPortfolioAccounts.e2e.shared`. */
const HAYDEN_ENS_ADDRESS = getAddress('0x50EC05ADe8280758E2077fcBC08D878D4aef79C3')
const HAYDEN_ENS_NAME = 'hayden.eth'
const ENS_REGISTRY = getAddress('0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e')
const ENS_UNIVERSAL_RESOLVER = getAddress('0xce01f8eee7E479C928F8919abD53E553a36CeF67')
const MULTICALL3 = getAddress('0xcA11bde05977b3631167028862bE2a173976CA11')
const PERMIT2 = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
/** Across SpokePool — CrossChainBridge review eth_getCode + eth_call. */
const ACROSS_ETHEREUM_SPOKE_POOL = getAddress('0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5')
/** Uniswap SwapRouter02 — wallet-connect / swap paths. */
const SWAP_ROUTER_02_MAINNET = getAddress('0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45')
/**
 * FE FeeOnTransferDetector (`chainInfo.feeOnTransferDetectorAddress`) — useSwapTaxes.validate.
 * Diary 20260811-100839: cold validate eth_call ~6–7s when bytecode not seeded/warmed.
 */
const FEE_ON_TRANSFER_DETECTOR_FE = getAddress('0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f')
/** Swap.e2e FOT TDP token (NEURAL). */
const NEURAL_FOT_MAINNET = getAddress('0x32b053f2cba79f80ada5078cb6b305da92bde6e1')
/** Common swap / TDP token — useSwapTaxes.validate cold path (diary 20260811-100839). */
const UNI_MAINNET = getAddress('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984')
const WETH_MAINNET = getAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')
const USDC_MAINNET = getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48')
const FOT_VALIDATE_AMOUNT = 10_000n
const MAINNET_CHAIN_ID = 1

const FEE_ON_TRANSFER_DETECTOR_VALIDATE_ABI = [
  {
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'baseToken', type: 'address' },
      { name: 'amountToBorrow', type: 'uint256' },
    ],
    name: 'validate',
    outputs: [
      {
        components: [
          { name: 'buyFeeBps', type: 'uint256' },
          { name: 'sellFeeBps', type: 'uint256' },
        ],
        name: 'fotResult',
        type: 'tuple',
      },
    ],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const

/** Same set as production useBestToken → getSupportedTokensForChain(1, verified+priority). */
export const USE_BEST_TOKEN_MAINNET: readonly Address[] = [
  getAddress('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'), // USDC
  getAddress('0xdAC17F958D2ee523a2206206994597C13D831ec7'), // USDT
  getAddress('0x6B175474E89094C44Da98b954EedeAC495271d0F'), // DAI
  getAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'), // WETH
  getAddress('0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'), // WBTC
  getAddress('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984'), // UNI
]

type Aggregate3Call = { target: Address; allowFailure: boolean; callData: Hex }

const MULTICALL3_AGGREGATE3_ABI = [
  {
    inputs: [
      {
        components: [
          { name: 'target', type: 'address' },
          { name: 'allowFailure', type: 'bool' },
          { name: 'callData', type: 'bytes' },
        ],
        name: 'calls',
        type: 'tuple[]',
      },
    ],
    name: 'aggregate3',
    outputs: [
      {
        components: [
          { name: 'success', type: 'bool' },
          { name: 'returnData', type: 'bytes' },
        ],
        name: 'returnData',
        type: 'tuple[]',
      },
    ],
    stateMutability: 'payable',
    type: 'function',
  },
] as const

const MULTICALL3_GET_ETH_BALANCE_ABI = [
  {
    inputs: [{ name: 'addr', type: 'address' }],
    name: 'getEthBalance',
    outputs: [{ name: 'balance', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const

/** ENS Registry `resolver(bytes32)` selector + node (Identicon / MiniPortfolio / Send). */
export function buildEnsRegistryResolverSelector(nodeNamehash: Hex): Hex {
  return (`0x0178b8bf${nodeNamehash.slice(2).padStart(64, '0')}`) as Hex
}

export const ENS_RESOLVER_SELECTOR = buildEnsRegistryResolverSelector(
  namehash(`${E2E_WALLET.slice(2).toLowerCase()}.addr.reverse`),
)

export const ENS_HAYDEN_REVERSE_RESOLVER_SELECTOR = buildEnsRegistryResolverSelector(
  namehash(`${HAYDEN_ENS_ADDRESS.slice(2).toLowerCase()}.addr.reverse`),
)

export const ENS_HAYDEN_ETH_FORWARD_RESOLVER_SELECTOR = buildEnsRegistryResolverSelector(
  namehash(HAYDEN_ENS_NAME),
)

/** Diary 20260809-171937: first shell ~97s after boot still aborted — keep fork storage hot. */
const DEFAULT_CONNECT_RPC_REFRESH_MS = 45_000

let connectRpcRefreshTimer: ReturnType<typeof setInterval> | undefined

export function buildFeeOnTransferValidateData(token: Address = USDC_MAINNET): Hex {
  return encodeFunctionData({
    abi: FEE_ON_TRANSFER_DETECTOR_VALIDATE_ABI,
    functionName: 'validate',
    args: [getAddress(token), WETH_MAINNET, FOT_VALIDATE_AMOUNT],
  })
}

export function buildMulticallAggregate3BalanceOfData(owner: Address = E2E_WALLET): Hex {
  const ownerAddress = getAddress(owner)
  const balanceOf = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [ownerAddress],
  })
  const calls: Aggregate3Call[] = USE_BEST_TOKEN_MAINNET.map((target) => ({
    target,
    allowFailure: true,
    callData: balanceOf,
  }))
  return encodeFunctionData({
    abi: MULTICALL3_AGGREGATE3_ABI,
    functionName: 'aggregate3',
    args: [calls],
  })
}

export function buildMulticallGetEthBalanceData(owner: Address = E2E_WALLET): Hex {
  return encodeFunctionData({
    abi: MULTICALL3_GET_ETH_BALANCE_ABI,
    functionName: 'getEthBalance',
    args: [getAddress(owner)],
  })
}

export function buildPermit2AllowanceAggregate3Data(owner: Address = E2E_WALLET): Hex {
  const ownerAddress = getAddress(owner)
  const allowance = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'allowance',
    args: [ownerAddress, PERMIT2],
  })
  const calls: Aggregate3Call[] = USE_BEST_TOKEN_MAINNET.map((target) => ({
    target,
    allowFailure: true,
    callData: allowance,
  }))
  return encodeFunctionData({
    abi: MULTICALL3_AGGREGATE3_ABI,
    functionName: 'aggregate3',
    args: [calls],
  })
}

/**
 * Wagmi connect often batches native balance + ERC-20 balanceOf (+ decimals) into one
 * Multicall3.aggregate3 — larger than useBestToken-only priming (diary 20260809-175958).
 */
export function buildWagmiConnectStyleAggregate3Data(owner: Address = E2E_WALLET): Hex {
  const ownerAddress = getAddress(owner)
  const getEthBalance = buildMulticallGetEthBalanceData(ownerAddress)
  const balanceOf = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [ownerAddress],
  })
  const decimals = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'decimals',
  })
  const calls: Aggregate3Call[] = [
    { target: MULTICALL3, allowFailure: true, callData: getEthBalance },
    ...USE_BEST_TOKEN_MAINNET.flatMap((target): Aggregate3Call[] => [
      { target, allowFailure: true, callData: balanceOf },
      { target, allowFailure: true, callData: decimals },
    ]),
  ]
  return encodeFunctionData({
    abi: MULTICALL3_AGGREGATE3_ABI,
    functionName: 'aggregate3',
    args: [calls],
  })
}

async function postJsonRpc(rpcUrl: string, method: string, params: unknown[]): Promise<void> {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (!res.ok) {
    throw new Error(`RPC ${method} HTTP ${res.status}`)
  }
  const json = (await res.json()) as { error?: { message?: string; code?: number } }
  if (json.error?.message) {
    throw new Error(`RPC ${method}: ${json.error.message}`)
  }
}

/** Run one warmup step; log and continue so a single revert cannot skip Multicall priming. */
async function runWarmupStep(label: string, operation: () => Promise<void>): Promise<void> {
  try {
    await operation()
  } catch (error) {
    getLogger().warn(`tradingApiWarmup: E2E Anvil connect step failed (${label})`, {
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

function resolveConnectRpcRefreshMs(): number {
  const raw = Number.parseInt(process.env.ANVIL_CONNECT_RPC_REFRESH_MS ?? '', 10)
  if (Number.isFinite(raw) && raw > 0) {
    return raw
  }
  return DEFAULT_CONNECT_RPC_REFRESH_MS
}

/**
 * Keep connect-time Anvil storage warm across long Playwright warm-stack diaries.
 * Timer is unref'd so it does not block process exit.
 */
export function scheduleE2eAnvilConnectRpcRefresh(): void {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }
  if (connectRpcRefreshTimer !== undefined) {
    return
  }
  const intervalMs = resolveConnectRpcRefreshMs()
  connectRpcRefreshTimer = setInterval(() => {
    const gate = getAnvilE2eRpcGateSnapshot()
    // Production remotes never pause client RPC for housekeeping — skip when FE is mid-storm.
    if (gate.waiting > 0 || gate.active >= Math.max(1, gate.concurrency - 1)) {
      getLogger().info('tradingApiWarmup: skip Anvil connect refresh (FE Anvil gate busy)', gate)
      return
    }
    void warmupE2eAnvilConnectRpcReads().catch(() => {
      // warmupE2eAnvilConnectRpcReads already logs soft failures
    })
  }, intervalMs)
  connectRpcRefreshTimer.unref?.()
  getLogger().info('tradingApiWarmup: scheduled E2E Anvil connect RPC refresh', { intervalMs })
}

/** Test helper — clear periodic refresh timer. */
export function clearE2eAnvilConnectRpcRefreshForTests(): void {
  if (connectRpcRefreshTimer !== undefined) {
    clearInterval(connectRpcRefreshTimer)
    connectRpcRefreshTimer = undefined
  }
}

export async function warmupE2eAnvilConnectRpcReads(): Promise<void> {
  if (process.env.PLAYWRIGHT_E2E !== '1' && process.env.IS_E2E_TEST !== 'true') {
    return
  }

  await warmupAnvilConnectRpcForOwner(E2E_WALLET)
}

/**
 * Prime Anvil fork storage for wallet connect / Portfolio / useBestToken paths.
 * Used by E2E startup warmup and local dev fund-on-connect (any owner on loopback Anvil).
 */
export async function warmupAnvilConnectRpcForOwner(owner: Address = E2E_WALLET): Promise<void> {
  const loopback = getOrderedRpcUrls(MAINNET_CHAIN_ID).find((url) => isLoopbackRpcUrl(url))
  if (!loopback) {
    getLogger().info('tradingApiWarmup: skip Anvil connect RPC warmup (no loopback RPC)')
    return
  }

  const ownerAddress = getAddress(owner)
  const startMs = Date.now()
  try {
    // Do not hold withAnvilE2eLocalRpcGate for the whole batch — that queued wallet-connect
    // `/api/rpc` Multicalls behind housekeeping (diary 20260809-175958 ~6.7s Slow). Priming
    // talks to Anvil directly; FE traffic keeps the gate for production-like parallelism.
    for (const address of [
      MULTICALL3,
      ENS_REGISTRY,
      ENS_UNIVERSAL_RESOLVER,
      PERMIT2,
      ACROSS_ETHEREUM_SPOKE_POOL,
      SWAP_ROUTER_02_MAINNET,
      FEE_ON_TRANSFER_DETECTOR_FE,
      NEURAL_FOT_MAINNET,
      ...USE_BEST_TOKEN_MAINNET,
    ]) {
      await runWarmupStep(`eth_getCode ${address}`, () =>
        postJsonRpc(loopback, 'eth_getCode', [address, 'latest']),
      )
    }

    await runWarmupStep('eth_getBalance', () =>
      postJsonRpc(loopback, 'eth_getBalance', [ownerAddress, 'latest']),
    )

    await runWarmupStep('ENS Registry.resolver E2E wallet reverse', () =>
      postJsonRpc(loopback, 'eth_call', [{ to: ENS_REGISTRY, data: ENS_RESOLVER_SELECTOR }, 'latest']),
    )
    await runWarmupStep('ENS Registry.resolver Hayden reverse', () =>
      postJsonRpc(loopback, 'eth_call', [
        { to: ENS_REGISTRY, data: ENS_HAYDEN_REVERSE_RESOLVER_SELECTOR },
        'latest',
      ]),
    )
    await runWarmupStep('ENS Registry.resolver hayden.eth forward', () =>
      postJsonRpc(loopback, 'eth_call', [
        { to: ENS_REGISTRY, data: ENS_HAYDEN_ETH_FORWARD_RESOLVER_SELECTOR },
        'latest',
      ]),
    )

    // Mirror forkWarmup: viem Universal Resolver path for Send forward + MiniPortfolio reverse.
    const ensClient = createPublicClient({
      chain: mainnet,
      transport: http(loopback, { timeout: 60_000 }),
    })
    await runWarmupStep('ENS getEnsAddress hayden.eth', async () => {
      await getEnsAddress(ensClient, { name: normalize(HAYDEN_ENS_NAME) })
    })
    await runWarmupStep('ENS getEnsName Hayden', async () => {
      await getEnsName(ensClient, { address: HAYDEN_ENS_ADDRESS })
    })
    await runWarmupStep('ENS getEnsName E2E wallet', async () => {
      await getEnsName(ensClient, { address: E2E_WALLET })
    })

    const balanceOfAgg = buildMulticallAggregate3BalanceOfData(ownerAddress)
    const wagmiConnectAgg = buildWagmiConnectStyleAggregate3Data(ownerAddress)
    const permit2Agg = buildPermit2AllowanceAggregate3Data(ownerAddress)
    const fotValidateUsdc = buildFeeOnTransferValidateData(USDC_MAINNET)
    const fotValidateUni = buildFeeOnTransferValidateData(UNI_MAINNET)
    const fotValidateNeural = buildFeeOnTransferValidateData(NEURAL_FOT_MAINNET)

    // Production connect: useBestToken multicall + wagmi batched native/ERC-20 reads.
    await runWarmupStep('Multicall3.aggregate3 balanceOf', () =>
      postJsonRpc(loopback, 'eth_call', [{ to: MULTICALL3, data: balanceOfAgg }, 'latest']),
    )
    await runWarmupStep('Multicall3.getEthBalance', () =>
      postJsonRpc(loopback, 'eth_call', [
        { to: MULTICALL3, data: buildMulticallGetEthBalanceData(ownerAddress) },
        'latest',
      ]),
    )
    await runWarmupStep('Multicall3.aggregate3 wagmi connect batch', () =>
      postJsonRpc(loopback, 'eth_call', [{ to: MULTICALL3, data: wagmiConnectAgg }, 'latest']),
    )
    await runWarmupStep('Multicall3.aggregate3 Permit2 allowance', () =>
      postJsonRpc(loopback, 'eth_call', [{ to: MULTICALL3, data: permit2Agg }, 'latest']),
    )

    // FE useSwapTaxes.validate — soft: may revert; still primes detector + V2 pair storage.
    // UNI is the common TDP/swap token that previously cold-path warned (diary 20260811-100839).
    for (const [label, data] of [
      ['FeeOnTransferDetector.validate USDC', fotValidateUsdc],
      ['FeeOnTransferDetector.validate UNI', fotValidateUni],
      ['FeeOnTransferDetector.validate NEURAL', fotValidateNeural],
    ] as const) {
      await runWarmupStep(label, async () => {
        try {
          await postJsonRpc(loopback, 'eth_call', [
            { to: FEE_ON_TRANSFER_DETECTOR_FE, data },
            'latest',
          ])
        } catch {
          // Expected for some tokens; eth_call still warms fork cache.
        }
      })
    }

    // Prime under parallel load like wallet-connect (two aggregate3 in flight).
    await runWarmupStep('parallel connect Multicall pair', async () => {
      await Promise.all([
        postJsonRpc(loopback, 'eth_call', [{ to: MULTICALL3, data: wagmiConnectAgg }, 'latest']),
        postJsonRpc(loopback, 'eth_call', [{ to: MULTICALL3, data: balanceOfAgg }, 'latest']),
      ])
    })

    getLogger().info('tradingApiWarmup: E2E Anvil ENS+Multicall connect reads warmed', {
      rpcUrl: loopback,
      owner: ownerAddress,
      durationMs: Date.now() - startMs,
    })
  } catch (error) {
    getLogger().warn(
      `tradingApiWarmup: E2E Anvil connect RPC warmup failed (non-critical): ${
        error instanceof Error ? error.message : String(error)
      }`,
      {
        error: error instanceof Error ? error.message : String(error),
        durationMs: Date.now() - startMs,
      },
    )
  }
}
