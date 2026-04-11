import { Interface } from '@ethersproject/abi'
import { BigNumber } from '@ethersproject/bignumber'
import { isAddress } from '@ethersproject/address'
import {
  CHAIN_TO_ADDRESSES_MAP,
  type ChainAddresses,
  Currency,
  CurrencyAmount,
  isExtendedOrSupportedChainId,
} from '@uniswap/sdk-core'
import { Pool as PoolV4, sortsBefore } from '@uniswap/v4-sdk'
import type { BaseProvider } from '@ethersproject/providers'
import JSBI from 'jsbi'
import { RPC_PROVIDERS } from 'constants/providers'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

const MAX_UINT128 = BigNumber.from(2).pow(128).sub(1)

const V4_SQRT_LIMIT_QUOTER_IFACE = new Interface([
  'function quoteExactInputSingleToSqrtLimit((address currency0,address currency1,uint24 fee,int24 tickSpacing,address hooks) poolKey,bool zeroForOne,uint128 exactAmountInMax,uint160 sqrtPriceLimitX96,bytes hookData) external returns (uint256 amountOut,uint256 gasEstimate)',
])

function chainAddressesFor(chainId: UniverseChainId): ChainAddresses | undefined {
  if (!isExtendedOrSupportedChainId(chainId)) {
    return undefined
  }
  return CHAIN_TO_ADDRESSES_MAP[chainId]
}

/**
 * Per-chain V4SqrtLimitQuoter (`packages/v4-periphery` lens). Set `v4SqrtLimitQuoterAddress` in sdk-core after deploy,
 * or override with `REACT_APP_V4_SQRT_LIMIT_QUOTER_<chainId>` (e.g. `REACT_APP_V4_SQRT_LIMIT_QUOTER_1`).
 */
export function getV4SqrtLimitQuoterAddress(chainId: UniverseChainId): string | undefined {
  const envKey = `REACT_APP_V4_SQRT_LIMIT_QUOTER_${chainId}`
  const fromEnv =
    typeof process !== 'undefined' && typeof process.env !== 'undefined'
      ? process.env[envKey]?.trim()
      : undefined
  if (fromEnv && isAddress(fromEnv)) {
    return fromEnv
  }
  const addrs = chainAddressesFor(chainId)
  const configured = addrs?.v4SqrtLimitQuoterAddress?.trim()
  if (configured && isAddress(configured)) {
    return configured
  }
  return undefined
}

/**
 * On-chain quote matching v4-sdk `Pool.getOutputAmount(amountIn, sqrtPriceLimitX96)` for exact-in single-hop.
 * Returns null if quoter unset, call fails, or output is zero.
 */
export async function quoteV4ExactInputSingleToSqrtLimit(params: {
  chainId: UniverseChainId
  currencyA: Currency
  currencyB: Currency
  fee: number
  tickSpacing: number
  onChainHooks: string
  zeroForOne: boolean
  sqrtPriceLimitX96: JSBI
  exactAmountInMax?: BigNumber
  provider?: BaseProvider
}): Promise<CurrencyAmount<Currency> | null> {
  const quoter = getV4SqrtLimitQuoterAddress(params.chainId)
  if (!quoter || !isAddress(params.onChainHooks)) {
    return null
  }

  const provider = params.provider ?? RPC_PROVIDERS[params.chainId]
  if (!provider) {
    return null
  }

  const poolKey = PoolV4.getPoolKey(
    params.currencyA,
    params.currencyB,
    params.fee,
    params.tickSpacing,
    params.onChainHooks,
  )

  const [c0, c1] = sortsBefore(params.currencyA, params.currencyB)
    ? [params.currencyA, params.currencyB]
    : [params.currencyB, params.currencyA]
  const outCurrency = params.zeroForOne ? c1 : c0

  const sqrtLimit = BigInt(params.sqrtPriceLimitX96.toString())
  const exactMax = params.exactAmountInMax ?? MAX_UINT128
  const hookData = '0x'

  const calldata = V4_SQRT_LIMIT_QUOTER_IFACE.encodeFunctionData('quoteExactInputSingleToSqrtLimit', [
    [
      poolKey.currency0,
      poolKey.currency1,
      poolKey.fee,
      poolKey.tickSpacing,
      poolKey.hooks,
    ],
    params.zeroForOne,
    exactMax,
    sqrtLimit,
    hookData,
  ])

  try {
    const ret = await provider.call({ to: quoter, data: calldata })
    const decoded = V4_SQRT_LIMIT_QUOTER_IFACE.decodeFunctionResult('quoteExactInputSingleToSqrtLimit', ret)
    const amountOut = decoded.amountOut as BigNumber
    if (amountOut.lte(0)) {
      return null
    }
    return CurrencyAmount.fromRawAmount(outCurrency, amountOut.toString())
  } catch {
    return null
  }
}
