/**
 * Canonical `ClassicQuote` for this monorepo: OpenAPI models under `__generated__/models` plus fields merged by
 * `yarn tradingapi:add-local-types` (`modifyTradingApiTypes.logic.ts` via `scripts/run-add-local-types.cjs`).
 *
 * Prefer importing {@link TradingApiClassicQuote} from this module (instead of the `__generated__` barrel) when you
 * need IDE/tsc to consistently see post-codegen patches such as `gasEstimates`.
 *
 * If the patch drifts (missing `gasEstimates`, or `gasEstimates` no longer matches `GasEstimate[]` from the same
 * `../types` module as `ClassicQuote.ts`'s `../../types`), `TradingApiClassicQuote` collapses to `never` until fixed.
 */
import type { ClassicQuote } from 'uniswap/src/data/tradingApi/__generated__/models/ClassicQuote'
// Same module as `__generated__/models/ClassicQuote.ts` → `import { GasEstimate } from '../../types'`
// (one fewer `../` because this file lives under `tradingApi/types/`).
import type { GasEstimate } from 'uniswap/src/data/tradingApi/types'

type EnforceGasEstimatesPatch<Q> =
  'gasEstimates' extends keyof Q
    ? Q['gasEstimates'] extends GasEstimate[] | undefined
      ? unknown
      : never
    : never

export type TradingApiClassicQuote = ClassicQuote & EnforceGasEstimatesPatch<ClassicQuote>
