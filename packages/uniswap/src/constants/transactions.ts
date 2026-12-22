export const TRANSACTION_CANCELLATION_GAS_FACTOR = 1.2 // Increase gas price offer by this factor when cancellation txs

export {
  AutoSlippage,
  MAX_AUTO_SLIPPAGE_TOLERANCE,
  MAX_CUSTOM_SLIPPAGE_TOLERANCE,
  MIN_AUTO_SLIPPAGE_TOLERANCE,
  QUOTE_SLIPPAGE_TOLERANCE_MAX,
  SLIPPAGE_CRITICAL_TOLERANCE,
} from '@uniswap/trading-api-route-types'

export const MAX_FIAT_INPUT_DECIMALS = 2

// Default settings for swap deadline thresholds
export const DEFAULT_CUSTOM_DEADLINE = 30 // 30 minutes
export const WARNING_DEADLINE_TOLERANCE = 60 // 1 hour
export const MAX_CUSTOM_DEADLINE = 3 * 24 * 60 // 3 days
