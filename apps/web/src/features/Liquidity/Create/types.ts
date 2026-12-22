/**
 * Shared Create types for D3 charts.
 * PriceRangeState lives in pages create/types (single source of truth).
 */
export type { PriceRangeState } from 'pages/Pool/Positions/create/types'
export { RangeAmountInputPriceMode } from 'pages/Pool/Positions/create/types'
import type { FeeData } from 'pages/Pool/Positions/create/types'

/** Source position being migrated (e.g. V3 → V4). */
export interface MigratingPosition {
  tickLower: number
  tickUpper: number
  isOutOfRange: boolean
  fee: FeeData
}
