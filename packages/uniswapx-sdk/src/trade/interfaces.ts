import { Currency, CurrencyAmount, Price, TradeType } from "@laotl5342/sdk-core";

import type { UnsignedPriorityOrder } from "../order/PriorityOrder.js";
import type { UnsignedV3DutchOrder } from "../order/V3DutchOrder.js";

/** Shape shared by {@link V3DutchOrderTrade} (for app layers that extend the base class). */
export interface IV3DutchOrderTrade<
  TInput extends Currency,
  TOutput extends Currency,
  TTradeType extends TradeType,
> {
  readonly tradeType: TTradeType;
  readonly order: UnsignedV3DutchOrder;
  readonly inputAmount: CurrencyAmount<TInput>;
  readonly outputAmount: CurrencyAmount<TOutput>;
  readonly outputAmounts: CurrencyAmount<TOutput>[];
  readonly executionPrice: Price<TInput, TOutput>;
  minimumAmountOut(): CurrencyAmount<TOutput>;
  maximumAmountIn(): CurrencyAmount<TInput>;
  worstExecutionPrice(): Price<TInput, TOutput>;
}

/** Shape shared by {@link PriorityOrderTrade} (for app layers that extend the base class). */
export interface IPriorityOrderTrade<
  TInput extends Currency,
  TOutput extends Currency,
  TTradeType extends TradeType,
> {
  readonly tradeType: TTradeType;
  readonly order: UnsignedPriorityOrder;
  readonly inputAmount: CurrencyAmount<TInput>;
  readonly outputAmount: CurrencyAmount<TOutput>;
  readonly outputAmounts: CurrencyAmount<TOutput>[];
  readonly executionPrice: Price<TInput, TOutput>;
  minimumAmountOut(): CurrencyAmount<TOutput>;
  maximumAmountIn(): CurrencyAmount<TInput>;
  worstExecutionPrice(): Price<TInput, TOutput>;
}
