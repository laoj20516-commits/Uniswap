/**
 * 进程内 Route DB 替身：实现 SOR {@link IRouteCachingProvider}，使 AlphaRouter 能走与 routing-api + Dynamo
 * 相同的「读缓存 → 未命中则链上 → 写缓存」路径，从而让 `swapRoute.hitsCachedRoute` / E2E `hitsCachedRoutes` 与 Lambda 语义一致。
 *
 * 读路径不过滤 TTL（与 {@link DynamoRouteCachingProvider#filterExpiredCachedRoutes} 对齐）；写入时仍设置 `blocksToLive`。
 */
import type { AlphaRouterConfig } from '@uniswap/smart-order-router'
import {
  CacheMode,
  CachedRoutes,
  IRouteCachingProvider,
} from '@uniswap/smart-order-router'
import type { SwapOptions } from '@uniswap/smart-order-router'
import { ChainId, Currency, CurrencyAmount, TradeType } from '@uniswap/sdk-core'
import { Protocol } from '@laotl5342/router-sdk'

function wrappedAddressLower(currency: Currency): string {
  return currency.wrapped.address.toLowerCase()
}

function determineCurrencyInOut(
  amount: CurrencyAmount<Currency>,
  quoteCurrency: Currency,
  tradeType: TradeType,
): { currencyIn: Currency; currencyOut: Currency } {
  return tradeType === TradeType.EXACT_INPUT
    ? { currencyIn: amount.currency, currencyOut: quoteCurrency }
    : { currencyIn: quoteCurrency, currencyOut: amount.currency }
}

function storageKey(
  chainId: ChainId,
  currencyIn: Currency,
  currencyOut: Currency,
  tradeType: TradeType,
  protocols: Protocol[],
  amountExact: string,
): string {
  const protos = [...protocols].sort().join(',')
  return `${chainId}:${wrappedAddressLower(currencyIn)}:${wrappedAddressLower(currencyOut)}:${tradeType}:${protos}:${amountExact}`
}

export class MemoryRouteCachingProvider extends IRouteCachingProvider {
  private readonly store = new Map<string, CachedRoutes>()

  clear(): void {
    this.store.clear()
  }

  size(): number {
    return this.store.size
  }

  public override async getCacheMode(
    _chainId: ChainId,
    _amount: CurrencyAmount<Currency>,
    _quoteCurrency: Currency,
    _tradeType: TradeType,
    _protocols: Protocol[],
  ): Promise<CacheMode> {
    return CacheMode.Livemode
  }

  protected override filterExpiredCachedRoutes(
    cachedRoutes: CachedRoutes | undefined,
    _blockNumber: number,
    _optimistic: boolean,
  ): CachedRoutes | undefined {
    return cachedRoutes
  }

  protected override async _getCachedRoute(
    chainId: ChainId,
    amount: CurrencyAmount<Currency>,
    quoteCurrency: Currency,
    tradeType: TradeType,
    protocols: Protocol[],
    _currentBlockNumber: number,
    _optimistic: boolean,
    _alphaRouterConfig?: AlphaRouterConfig,
    _swapOptions?: SwapOptions,
  ): Promise<CachedRoutes | undefined> {
    const { currencyIn, currencyOut } = determineCurrencyInOut(amount, quoteCurrency, tradeType)
    const key = storageKey(chainId, currencyIn, currencyOut, tradeType, protocols, amount.toExact())
    return this.store.get(key)
  }

  protected override async _setCachedRoute(
    cachedRoutes: CachedRoutes,
    amount: CurrencyAmount<Currency>,
  ): Promise<boolean> {
    const key = storageKey(
      cachedRoutes.chainId,
      cachedRoutes.currencyIn,
      cachedRoutes.currencyOut,
      cachedRoutes.tradeType,
      cachedRoutes.protocolsCovered,
      amount.toExact(),
    )
    this.store.set(key, cachedRoutes)
    return true
  }

  protected override async _getBlocksToLive(_cachedRoutes: CachedRoutes, _amount: CurrencyAmount<Currency>): Promise<number> {
    return 1_000_000
  }

  protected override async _deleteCachedRoute(cachedRoutes: CachedRoutes): Promise<boolean> {
    const key = storageKey(
      cachedRoutes.chainId,
      cachedRoutes.currencyIn,
      cachedRoutes.currencyOut,
      cachedRoutes.tradeType,
      cachedRoutes.protocolsCovered,
      cachedRoutes.originalAmount,
    )
    return this.store.delete(key)
  }
}
