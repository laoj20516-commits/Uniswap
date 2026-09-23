import {
  createPublicClient,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  namehash,
  type Abi,
  type Address,
  type ContractFunctionName,
  type ReadContractParameters,
  type ReadContractReturnType,
} from 'viem'
import { getEnsAddress, getEnsName, normalize } from 'viem/ens'
import { mainnet } from 'viem/chains'
import { FeeAmount, Pool } from '@laotl5342/v3-sdk'
import { Token } from '@uniswap/sdk-core'
import { createAnvilRpcClientForUrl } from 'playwright/anvil/utils'
import type { AnvilRpcClient } from 'playwright/anvil/types'
import { seedLocalMainnetBytecodeOnAnvil } from 'test-fixtures/anvil/seedLocalMainnetBytecode'
import { PLAYWRIGHT_ANVIL_TEST_WALLET } from 'test-fixtures/anvil/anvilTestWalletAddress'
import { ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS } from 'playwright/fixtures/e2eTimeouts'
import { getPermit2BalanceCandidateTokens } from 'utils/permit2BalanceCandidates'

/** Mainnet USDT — swap / switchNetwork E2E token picker touches balance storage on fork. */
const USDT_MAINNET = getAddress('0xdAC17F958D2ee523a2206206994597C13D831ec7')
const WETH_MAINNET = getAddress('0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2')
const USDC_MAINNET = getAddress('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
/** wagmi / viem Multicall3 — cold eth_call storms hit this first on /api/rpc. */
const MULTICALL3_MAINNET = getAddress('0xcA11bde05977b3631167028862bE2a173976CA11')
/** Across SpokePool — CrossChainBridge / bridge review eth_getCode + eth_call. */
const ACROSS_ETHEREUM_SPOKE_POOL = getAddress('0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5')
/** Uniswap SwapRouter02 — wallet-connect / swap paths lazy-fetch code on fork. */
const SWAP_ROUTER_02_MAINNET = getAddress('0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45')
/** Permit2 — connect-time allowance reads after useBestToken. */
const PERMIT2_MAINNET = getAddress('0x000000000022D473030F116dDEE9F6B43aC78BA3')
/** ENS Registry — Identicon / UniTags reverse lookup (resolver(bytes32) = 0x0178b8bf). */
const ENS_REGISTRY_MAINNET = getAddress('0x00000000000C2E074eC69A0dFb2997BA6C7d2e1e')
/** ENS Universal Resolver — wagmi ens hooks often hit this under exclusive Anvil. */
const ENS_UNIVERSAL_RESOLVER_MAINNET = getAddress('0xce01f8eee7E479C928F8919abD53E553a36CeF67')
/** MiniPortfolio / Send ENS E2E — `hayden.eth` owner (same as MiniPortfolioAccounts.e2e.shared). */
const HAYDEN_ENS_ADDRESS = getAddress('0x50EC05ADe8280758E2077fcBC08D878D4aef79C3')
const HAYDEN_ENS_NAME = 'hayden.eth'
/** Public Resolver used by hayden.eth (NameWrapper era) — exclusive Anvil must have bytecode warm. */
const HAYDEN_ENS_PUBLIC_RESOLVER = getAddress('0xf29100983E058B709F3D539b0C765937B804AC15')
/**
 * FE FeeOnTransferDetector (`chainInfo.feeOnTransferDetectorAddress`) — useSwapTaxes.validate.
 * Distinct from SOR TokenFeeDetector `0xbc708B…`. Diary 20260811-100839: cold validate ~6–7s.
 */
const FEE_ON_TRANSFER_DETECTOR_FE = getAddress('0x19C97dc2a25845C7f9d1d519c8C2d4809c58b43f')
/** Swap.e2e / TDP popular token — warm V2 UNI/WETH flash-loan path used by useSwapTaxes. */
const UNI_MAINNET = getAddress('0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984')
/** Swap.e2e FOT TDP token (NEURAL) — warm validate flash-loan path for that address. */
const NEURAL_FOT_MAINNET = getAddress('0x32b053f2cba79f80ada5078cb6b305da92bde6e1')
const FOT_VALIDATE_AMOUNT = 10_000n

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

const ENS_REGISTRY_RESOLVER_ABI = [
  {
    inputs: [{ name: 'node', type: 'bytes32' }],
    name: 'resolver',
    outputs: [{ name: '', type: 'address' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const

/**
 * Fallback when chainInfo / common bases cannot resolve (tests / incomplete env).
 * Matches mainnet `getPermit2BalanceCandidateTokens` (stablecoins ∪ common-base ERC-20s).
 */
const FALLBACK_USE_BEST_TOKEN_MAINNET: readonly Address[] = [
  USDC_MAINNET,
  USDT_MAINNET,
  getAddress('0x6B175474E89094C44Da98b954EedeAC495271d0F'), // DAI
  WETH_MAINNET,
  getAddress('0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599'), // WBTC
]

/**
 * Same token set as production `useBestToken` → `getPermit2BalanceCandidateTokens(1)`.
 * Diary 20260809-104155: connect Multicall3.aggregate3 cold-fetched missing DAI/WBTC storage ~7–9s.
 */
export function resolveUseBestTokenMainnetWarmupAddresses(): Address[] {
  try {
    const fromCandidates = getPermit2BalanceCandidateTokens(1)
      .map((t) => t.addresses[1])
      .filter((raw): raw is `0x${string}` => typeof raw === 'string' && raw.length > 0)
      .map((raw) => getAddress(raw))
    if (fromCandidates.length > 0) {
      return fromCandidates
    }
  } catch {
    // Jest / partial graphs may not load uniswap chainInfo — use production fallback list.
  }
  return [...FALLBACK_USE_BEST_TOKEN_MAINNET]
}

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

const V3_POOL_SLOT0_ABI = [
  {
    inputs: [],
    name: 'slot0',
    outputs: [
      { name: 'sqrtPriceX96', type: 'uint160' },
      { name: 'tick', type: 'int24' },
      { name: 'observationIndex', type: 'uint16' },
      { name: 'observationCardinality', type: 'uint16' },
      { name: 'observationCardinalityNext', type: 'uint16' },
      { name: 'feeProtocol', type: 'uint8' },
      { name: 'unlocked', type: 'bool' },
    ],
    stateMutability: 'view',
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

async function readContractWithRetry<
  const abi extends Abi | readonly unknown[],
  functionName extends ContractFunctionName<abi, 'pure' | 'view'>,
>(
  client: AnvilRpcClient,
  params: ReadContractParameters<abi, functionName>,
  maxAttempts = 3,
): Promise<ReadContractReturnType<abi, functionName>> {
  let lastError: unknown
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await client.readContract(params)
    } catch (error) {
      lastError = error
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 750 * attempt))
      }
    }
  }
  throw lastError
}

/**
 * Swap / switchNetwork E2E and local prod-parity fork prep touch ERC-20 balances on fork.
 * Universal Router, Permit2, Multicall3 bytecode are seeded locally (seedLocalMainnetBytecode).
 * Also warm WETH/USDC V3 pool slot0 + Multicall3 getEthBalance so first /api/rpc eth_call
 * does not block on Alchemy lazy fetch during review submit.
 * Connect path: mirror `useBestToken` Multicall3.aggregate3(balanceOf×verified tokens).
 * EIP-7702: designator on test EOA is set in testWallet.prepareAnvilEip7702Delegation / backend warmup.
 */
export async function warmAnvilForkForSwapE2e(rpcHttpUrl: string): Promise<void> {
  await seedLocalMainnetBytecodeOnAnvil(rpcHttpUrl)

  const client = createAnvilRpcClientForUrl(rpcHttpUrl)
  const owner = getAddress(PLAYWRIGHT_ANVIL_TEST_WALLET)
  const bestTokenWarmup = resolveUseBestTokenMainnetWarmupAddresses()

  // Prefetch code + balance/decimals/allowance storage for every connect-time verified token.
  for (const token of bestTokenWarmup) {
    await client.request({
      method: 'eth_getCode',
      params: [token, 'latest'],
    })
    await readContractWithRetry(client, {
      address: token,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [owner],
    })
    await readContractWithRetry(client, {
      address: token,
      abi: erc20Abi,
      functionName: 'decimals',
    })
    await readContractWithRetry(client, {
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [owner, PERMIT2_MAINNET],
    })
  }

  // Prefetch fork state used by ETH→USDC classic swap (Errors / Swap E2E).
  // Mainnet WETH/USDC 0.05% pool (FeeAmount.LOW) is the primary route for small ETH→USDC swaps.
  const weth = new Token(1, WETH_MAINNET, 18, 'WETH')
  const usdc = new Token(1, USDC_MAINNET, 6, 'USDC')
  for (const fee of [FeeAmount.LOW, FeeAmount.MEDIUM] as const) {
    const poolAddress = getAddress(Pool.getAddress(weth, usdc, fee))
    await readContractWithRetry(client, {
      address: poolAddress,
      abi: V3_POOL_SLOT0_ABI,
      functionName: 'slot0',
    })
  }

  await readContractWithRetry(client, {
    address: MULTICALL3_MAINNET,
    abi: MULTICALL3_GET_ETH_BALANCE_ABI,
    functionName: 'getEthBalance',
    args: [owner],
  })

  // Production connect: useBestToken → publicClient.multicall({ balanceOf × verified tokens }).
  const balanceOfCallData = encodeFunctionData({
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [owner],
  })
  await readContractWithRetry(client, {
    address: MULTICALL3_MAINNET,
    abi: MULTICALL3_AGGREGATE3_ABI,
    functionName: 'aggregate3',
    args: [
      bestTokenWarmup.map((target) => ({
        target,
        allowFailure: true,
        callData: balanceOfCallData,
      })),
    ],
  })

  // Limit form / useReadContracts often re-queries USDC alone after connect.
  await readContractWithRetry(client, {
    address: MULTICALL3_MAINNET,
    abi: MULTICALL3_AGGREGATE3_ABI,
    functionName: 'aggregate3',
    args: [
      [
        {
          target: USDC_MAINNET,
          allowFailure: true,
          callData: balanceOfCallData,
        },
      ],
    ],
  })

  // Prefetch bytecode for bridge / router / ENS / FE FoT detector singletons.
  for (const address of [
    ACROSS_ETHEREUM_SPOKE_POOL,
    SWAP_ROUTER_02_MAINNET,
    PERMIT2_MAINNET,
    ENS_REGISTRY_MAINNET,
    ENS_UNIVERSAL_RESOLVER_MAINNET,
    FEE_ON_TRANSFER_DETECTOR_FE,
    NEURAL_FOT_MAINNET,
    HAYDEN_ENS_ADDRESS,
    HAYDEN_ENS_PUBLIC_RESOLVER,
  ] as const) {
    await client.request({
      method: 'eth_getCode',
      params: [address, 'latest'],
    })
  }

  // Production useSwapTaxes → FeeOnTransferDetector.validate(token, WETH, 10000).
  // Soft-fail: validate may revert for some tokens; we only need fork storage warm.
  // Include UNI (common swap / TDP) — diary 20260811-100839 cold path without pair cache.
  for (const token of [USDC_MAINNET, UNI_MAINNET, NEURAL_FOT_MAINNET] as const) {
    try {
      await readContractWithRetry(client, {
        address: FEE_ON_TRANSFER_DETECTOR_FE,
        abi: FEE_ON_TRANSFER_DETECTOR_VALIDATE_ABI,
        functionName: 'validate',
        args: [token, WETH_MAINNET, FOT_VALIDATE_AMOUNT],
      })
    } catch {
      // validate reverts for some tokens; eth_call still primes detector + pair storage.
    }
  }

  // Diary 20260809-131607: remotes-only ENS eth_call burned ~28s under event-loop load.
  // Prime fork-pin ENS Registry.resolver nodes so rpcProxy Anvil-first hits without remote failover:
  // - E2E wallet reverse (Identicon / connect)
  // - Hayden reverse + hayden.eth forward (MiniPortfolio / Send ENS closed loop)
  const ensNodes = [
    namehash(`${owner.slice(2).toLowerCase()}.addr.reverse`),
    namehash(`${HAYDEN_ENS_ADDRESS.slice(2).toLowerCase()}.addr.reverse`),
    namehash(HAYDEN_ENS_NAME),
  ] as const
  for (const node of ensNodes) {
    await readContractWithRetry(client, {
      address: ENS_REGISTRY_MAINNET,
      abi: ENS_REGISTRY_RESOLVER_ABI,
      functionName: 'resolver',
      args: [node],
    })
  }

  // Universal Resolver path used by production `useAddressFromEns` / `useENSName` (viem).
  // Dedicated PublicClient — AnvilTestClient is a minimal fixture surface, not a full viem Client.
  const ensClient = createPublicClient({
    chain: mainnet,
    transport: http(rpcHttpUrl, { timeout: ANVIL_E2E_RPC_TRANSPORT_TIMEOUT_MS }),
  })
  try {
    await getEnsAddress(ensClient, { name: normalize(HAYDEN_ENS_NAME) })
  } catch {
    // soft-fail — remotes remain failover via rpcProxy
  }
  try {
    await getEnsName(ensClient, { address: HAYDEN_ENS_ADDRESS })
  } catch {
    // soft-fail
  }
  try {
    await getEnsName(ensClient, { address: owner })
  } catch {
    // soft-fail — E2E wallet may have no reverse primary name
  }
}
