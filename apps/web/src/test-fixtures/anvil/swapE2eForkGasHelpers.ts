import type { TransactionResponse } from '@ethersproject/abstract-provider'
import { JsonRpcProvider } from '@ethersproject/providers'
import type { JsonRpcSigner } from '@ethersproject/providers'
import { CurrencyAmount, Ether, Percent, Token, TradeType, WETH9 } from '@uniswap/sdk-core'
import { Trade } from '@uniswap/router-sdk'
import {
  SwapRouter,
  UNIVERSAL_ROUTER_ADDRESS,
  UniversalRouterVersion,
} from '@uniswap/universal-router-sdk'
import {
  FeeAmount,
  nearestUsableTick,
  Pool,
  Route as V3RouteSDK,
  TICK_SPACINGS,
  TickMath,
} from '@laotl5342/v3-sdk'
import { BigNumber, Contract } from 'ethers'
import JSBI from 'jsbi'
import { getAddress, parseEther } from 'viem'
import { resolveAnvilMainnetRpcHttpUrl } from 'test-fixtures/anvil/anvilRpcUrl'
import { PLAYWRIGHT_ANVIL_TEST_WALLET } from 'test-fixtures/anvil/testWallet'

export const WETH = WETH9[1]
export const USDC = new Token(1, '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', 6, 'USDC', 'USD//C')
const ETH = Ether.onChain(1)

const V3_POOL_ABI = [
  'function slot0() external view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)',
  'function liquidity() external view returns (uint128)',
]

const WETH_ABI = [
  'function deposit() payable',
  'function withdraw(uint256 wad)',
]

function getFeeTier(tokenA: string, tokenB: string): FeeAmount {
  const [token0, token1] =
    tokenA.toLowerCase() < tokenB.toLowerCase() ? [tokenA, tokenB] : [tokenB, tokenA]
  if (
    token0.toLowerCase() === USDC.address.toLowerCase() &&
    token1.toLowerCase() === WETH.address.toLowerCase()
  ) {
    return FeeAmount.LOW
  }
  return FeeAmount.MEDIUM
}

export function resolveSwapE2eForkGasRpcUrl(): string {
  return resolveAnvilMainnetRpcHttpUrl()
}

export async function assertAnvilMainnetFork(rpcHttpUrl: string): Promise<void> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5_000)
  try {
    const res = await fetch(rpcHttpUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }),
      signal: controller.signal,
    })
    if (!res.ok) {
      throw new Error(`RPC HTTP ${res.status} ${res.statusText}`)
    }
    const body = (await res.json()) as { result?: string; error?: { message?: string } }
    if (body.error) {
      throw new Error(body.error.message ?? 'json-rpc error')
    }
    if (body.result !== '0x1') {
      throw new Error(
        `Anvil fork is not on mainnet (chainId=${body.result}); run \`yarn anvil:mainnet:pinned\``,
      )
    }
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(
      `Local Anvil not reachable at ${rpcHttpUrl} (${detail}). Start \`yarn anvil:mainnet:pinned\` first.`,
    )
  } finally {
    clearTimeout(timeout)
  }
}

async function getAnvilTestSigner(rpcHttpUrl: string): Promise<JsonRpcSigner> {
  const provider = new JsonRpcProvider(rpcHttpUrl)
  const wallet = getAddress(PLAYWRIGHT_ANVIL_TEST_WALLET)
  await provider.send('anvil_impersonateAccount', [wallet])
  return provider.getSigner(wallet)
}

export async function makeV3PoolFromAnvil(
  rpcHttpUrl: string,
  tokenA: Token,
  tokenB: Token,
  fee?: FeeAmount,
): Promise<Pool> {
  const signer = await getAnvilTestSigner(rpcHttpUrl)
  const feeTier = fee ?? getFeeTier(tokenA.address, tokenB.address)
  const poolAddress = Pool.getAddress(tokenA, tokenB, feeTier)
  const poolContract = new Contract(poolAddress, V3_POOL_ABI, signer)
  const slot0 = await poolContract.slot0()
  const liquidity = await poolContract.liquidity()
  const sqrtRatioX96 = slot0.sqrtPriceX96
  const tickCurrent = slot0.tick
  const liquidityJs = liquidity.toString()

  const [token0, token1] = tokenA.sortsBefore(tokenB) ? [tokenA, tokenB] : [tokenB, tokenA]
  const liquidityNetMax = JSBI.multiply(JSBI.BigInt(liquidityJs), JSBI.BigInt(-1))

  return new Pool(token0, token1, feeTier, sqrtRatioX96, liquidityJs, tickCurrent, [
    {
      index: nearestUsableTick(TickMath.MIN_TICK, TICK_SPACINGS[feeTier]),
      liquidityNet: liquidityJs,
      liquidityGross: liquidityJs,
    },
    {
      index: nearestUsableTick(TickMath.MAX_TICK, TICK_SPACINGS[feeTier]),
      liquidityNet: liquidityNetMax,
      liquidityGross: liquidityJs,
    },
  ])
}

/** Production wrap path: WETH.deposit() via `getWrapTransactionRequest`. */
export async function depositWethOnAnvilForGas(
  rpcHttpUrl: string,
  amountEth: string,
): Promise<TransactionResponse> {
  const signer = await getAnvilTestSigner(rpcHttpUrl)
  const weth = new Contract(WETH.address, WETH_ABI, signer)
  return weth.deposit({ value: parseEther(amountEth) })
}

/** Production unwrap path: WETH.withdraw() via `getWrapTransactionRequest`. */
export async function withdrawWethOnAnvilForGas(
  rpcHttpUrl: string,
  amountEth: string,
): Promise<TransactionResponse> {
  const signer = await getAnvilTestSigner(rpcHttpUrl)
  const weth = new Contract(WETH.address, WETH_ABI, signer)
  return weth.withdraw(parseEther(amountEth))
}

/**
 * Production classic swap path: `useUniversalRouter` → `@uniswap/universal-router-sdk` SwapRouter
 * on mainnet Universal Router V1_2 (Permit2 slots warmed in wallet prep).
 */
export async function executeUniversalRouterEthToUsdcExactIn(
  rpcHttpUrl: string,
  amountInEth: string,
): Promise<TransactionResponse> {
  const signer = await getAnvilTestSigner(rpcHttpUrl)
  const amountIn = CurrencyAmount.fromRawAmount(ETH, parseEther(amountInEth).toString())
  const pool = await makeV3PoolFromAnvil(rpcHttpUrl, WETH, USDC)
  const trade = await Trade.fromRoute(new V3RouteSDK([pool], ETH, USDC), amountIn, TradeType.EXACT_INPUT)
  const { calldata, value } = SwapRouter.swapCallParameters(trade, {
    slippageTolerance: new Percent(50, 10_000),
    deadlineOrPreviousBlockhash: '2000000000',
  })

  return signer.sendTransaction({
    to: UNIVERSAL_ROUTER_ADDRESS(UniversalRouterVersion.V1_2, 1),
    data: calldata,
    value: BigNumber.from(value),
  })
}
