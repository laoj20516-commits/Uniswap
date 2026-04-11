import { invariant } from '../../utils/invariant.js'

import { Currency, Price, Token } from '@laotl5342/sdk-core'
import { Pool as V3Pool } from '@laotl5342/v3-sdk'
import { Pair } from '@laotl5342/v2-sdk'
import { Pool as V4Pool } from '@uniswap/v4-sdk'

/** Pools that may appear in a mixed V2 / V3 / V4 route */
export type MixedRoutePool = Pair | V3Pool | V4Pool

/** @deprecated Prefer `MixedRoutePool`; kept for compatibility with upstream smart-order-router. */
export type TPool = MixedRoutePool

/**
 * Represents a list of pools or pairs through which a swap can occur
 * @template TInput The input token
 * @template TOutput The output token
 */
export class MixedRouteSDK<TInput extends Currency, TOutput extends Currency> {
  public readonly pools: MixedRoutePool[]
  /** Currencies along the hop sequence (wrapped native where the route starts from ERC20-style input). */
  public readonly path: Currency[]
  public readonly input: TInput
  public readonly output: TOutput

  private _midPrice: Price<TInput, TOutput> | null = null

  /**
   * Creates an instance of route.
   * @param pools An array of `MixedRoutePool` objects (pairs or pools), ordered by the route the swap will take
   * @param input The input token
   * @param output The output token
   */
  public constructor(pools: MixedRoutePool[], input: TInput, output: TOutput) {
    invariant(pools.length > 0, 'POOLS')

    const chainId = pools[0].chainId
    const allOnSameChain = pools.every((pool) => pool.chainId === chainId)
    invariant(allOnSameChain, 'CHAIN_IDS')

    const startCurrency: Currency = input.wrapped
    invariant(pools[0].involvesToken(startCurrency as Token), 'INPUT')

    invariant(pools[pools.length - 1].involvesToken(output.wrapped), 'OUTPUT')

    /**
     * Normalizes token0-token1 order and selects the next currency step to add to the path
     */
    const currencyPath: Currency[] = [startCurrency]
    for (const [i, pool] of pools.entries()) {
      const currentInput = currencyPath[i]
      invariant(
        currentInput.equals(pool.token0) || currentInput.equals(pool.token1),
        'PATH',
      )
      const nextCurrency = currentInput.equals(pool.token0) ? pool.token1 : pool.token0
      currencyPath.push(nextCurrency)
    }

    this.pools = pools
    this.path = currencyPath
    this.input = input
    this.output = output ?? (currencyPath[currencyPath.length - 1] as TOutput)
  }

  public get chainId(): number {
    return this.pools[0].chainId
  }

  /**
   * Returns the mid price of the route
   */
  public get midPrice(): Price<TInput, TOutput> {
    if (this._midPrice !== null) return this._midPrice

    const wrappedIn = this.input.wrapped
    let nextInput: Currency = this.pools[0].token0.equals(wrappedIn)
      ? this.pools[0].token1
      : this.pools[0].token0
    // Pair/V3/V4 的 token0Price 在类型上可能是 Price<Token,Token> 或 Price<Currency,Currency>；
    // 统一按 Currency 价相乘，避免 dist 与源码两套 sdk-core 的 Price 私有字段不兼容。
    let acc = (
      this.pools[0].token0.equals(wrappedIn) ? this.pools[0].token0Price : this.pools[0].token1Price
    ) as Price<Currency, Currency>

    for (let i = 1; i < this.pools.length; i++) {
      const pool = this.pools[i]
      if (nextInput.equals(pool.token0)) {
        nextInput = pool.token1
        acc = acc.multiply(pool.token0Price as Price<Currency, Currency>)
      } else {
        nextInput = pool.token0
        acc = acc.multiply(pool.token1Price as Price<Currency, Currency>)
      }
    }

    return (this._midPrice = new Price(this.input, this.output, acc.denominator, acc.numerator))
  }
}
