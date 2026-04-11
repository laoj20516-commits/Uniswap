import { Currency, CurrencyAmount, Price, TradeType } from "@laotl5342/sdk-core";

export interface IV3DutchOrderTrade<
  TInput extends Currency,
  TOutput extends Currency,
  TTradeType extends TradeType
> {
  readonly tradeType: TTradeType;
  readonly inputAmount: CurrencyAmount<TInput>;
  readonly outputAmount: CurrencyAmount<TOutput>;
  readonly outputAmounts: CurrencyAmount<TOutput>[];
  readonly executionPrice: Price<TInput, TOutput>;
  minimumAmountOut(): CurrencyAmount<TOutput>;
  maximumAmountIn(): CurrencyAmount<TInput>;
  worstExecutionPrice(): Price<TInput, TOutput>;
}
