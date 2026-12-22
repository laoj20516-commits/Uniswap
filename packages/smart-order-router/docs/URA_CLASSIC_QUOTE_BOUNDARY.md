# AlphaRouter vs URA Classic Quote

`@uniswap/smart-order-router` (this package) finds swap routes and returns `SwapRoute` / `CurrencyAmount` values. It does **not** emit Trading API / Unified Routing API fields such as:

- `amountDecimals` / `quoteDecimals`
- `limitPrice` / `classicReferenceAmounts`
- `midPriceFormatted` / `midPriceFormattedInverted`

Those are produced when the **interface backend** serializes a quote (`backend/src/services/quoteService.ts`, `quoteAlphaRouter/generateQuoteAlphaRouter.ts`) into the URA `CLASSIC` / `LIMIT_ORDER` JSON shape consumed by `apps/web`.

## Classic `amount` / `quote` axis (fixed leg vs other leg)

| `tradeType`   | `amount` raw field      | `quote` raw field        |
|---------------|-------------------------|--------------------------|
| `EXACT_INPUT` | tokenIn (specified)     | tokenOut (computed)      |
| `EXACT_OUTPUT`| tokenOut (specified)    | tokenIn (computed)       |

This is the **SOR / URA classic axis**. It is correct for routing and integer `limitPrice`, but it is **not** the same as the **tokenIn/tokenOut** axis used for limit-page mid price display.

## Limit market price (`limit_market_price`)

Official `app.uniswap.org/limit` behavior is implemented in the monorepo shared layer:

- `packages/utilities/src/tradingApi/limitOrderMarketPriceLogic.ts` — `buildClassicReferenceAmounts`, `computeLimitMarketMidStrings`
- `packages/utilities/src/tradingApi/limitMidPriceDisplay.ts` — `SwapTradeAmount` + `en-US`
- `packages/utilities/src/tradingApi/quoteClassicDecimals.ts` — `resolveClassicQuoteDecimalsForLimitPrice` (**integer limitPrice only**, not mid display)

Do not map `classic.amount`/`classic.quote` through `resolveClassicQuoteDecimalsForLimitPrice` and then call `computeMidPriceFormatted(amount, quote, dIn, dOut)` for limit UI; on `EXACT_OUTPUT` that yields wrong mids (e.g. `0.00000000210656` for ETH→USDC).

## Where to change behavior

| Goal                         | Change in                          |
|-----------------------------|-------------------------------------|
| Route quality / gas / pools   | `packages/smart-order-router`       |
| URA JSON / limit anchor     | `backend` + `packages/utilities`    |
| Limit form / price input    | `apps/web` (`state/routing`, `Limit`)|
