# SOR vs `quoteService.multihop` routing

## Summary

The backend has **two** classic quote routing paths:

| Path | Entry | Data source | When used |
|------|--------|-------------|-----------|
| **Alpha Router (SOR)** | `generateQuoteAlphaRouter.ts` | `@uniswap/smart-order-router` + on-chain/subgraph pools | Env/chain flags that enable alpha router (see `quoteService` routing branch) |
| **Local multihop** | `quoteService.multihop.ts` | `localDataService` / unified token list pools | Fallback when SOR is disabled, fails, or chain lacks SOR coverage |

Long-term goal: **expand SOR coverage** so multihop heuristics (intermediate tokens, local pool transforms) diverge less from the official Uniswap interface.

## Divergence risks (multihop)

- **Pool set**: local JSON/subgraph snapshots may omit pools SOR would consider (or include stale V4 entries skipped in multihop).
- **Stablecoin preference**: Optimism USDC vs USDC.e — backend `quoteService.poolStablecoinPreference` uses `INTERFACE_CANONICAL_TOKENS` from `utilities/src/tradingApi/constants.ts`; multihop must drop legacy pools when the request uses canonical USDC.
- **Native / WETH**: Trading API native placeholder `0x0000…` vs route endpoint WETH — alignment checks live in `utilities/src/tradingApi/classicQuoteAlignment.ts` (not a routing fix).
- **V4 pools**: multihop explicitly skips some V4 local pools where legacy route builders cannot represent them; SOR may route differently.

## Recommended evaluation checklist

1. Log or metric: `% of classic quotes` by `generateQuoteAlphaRouter` vs `multihop` per chainId.
2. For top pairs (ETH/USDC on mainnet, OP USDC), compare route hop count and terminal token addresses against production interface (with `QUOTE_INTERFACE_ALIGNMENT_CHECK=1`).
3. When multihop wins, document **why** (SOR disabled env, timeout, empty pool list).
4. Prioritize enabling SOR on chains where multihop still serves >10% of classic quotes.

## Related code

- `backend/src/services/quoteAlphaRouter/generateQuoteAlphaRouter.ts`
- `backend/src/services/quoteService.multihop.ts`
- `utilities/src/tradingApi/classicQuoteAlignment.ts`
- `packages/uniswap/src/features/transactions/swap/utils/tradingApi.ts` (`validateTrade` / USDC family)
