import type { Pair } from '@laotl5342/v2-sdk'
import { DepositInputForm } from 'components/Liquidity/DepositInputForm'
import type { ComponentProps } from 'react'

export type LiquidityDepositInputFormProps = ComponentProps<typeof DepositInputForm> & {
  /**
   * V2 pool pair when known (`CreateV2PositionInfo.pair` / `V2PairInfo.pair`).
   * Add-liquidity and increase-liquidity always use dual-token `DepositInputForm`;
   * `pair` is metadata for V2 context, not a switch to LP-share input.
   */
  pair?: Pair
}

/**
 * Create / increase liquidity deposit: dual-token amounts via `useDepositInfo`.
 * V2 with optional `pair` still deposits token0 + token1 (production standard).
 */
export function LiquidityDepositInputForm({ pair: _pair, ...depositProps }: LiquidityDepositInputFormProps) {
  return <DepositInputForm {...depositProps} />
}
