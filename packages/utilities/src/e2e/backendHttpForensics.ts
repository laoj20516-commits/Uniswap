/** Stable E2E issue codes for multi-process HTTP surfaces (RPC / Connect proxy / URA / gating). */

export const RpcProxyE2eIssueCode = {
  Completed: 'RPC_PROXY_COMPLETED',
  Failed: 'RPC_PROXY_FAILED',
  Degraded: 'RPC_PROXY_DEGRADED',
  BadRequest: 'RPC_PROXY_BAD_REQUEST',
} as const

export type RpcProxyE2eIssueCode = (typeof RpcProxyE2eIssueCode)[keyof typeof RpcProxyE2eIssueCode]

export const ConnectProxyE2eIssueCode = {
  HopCompleted: 'CONNECT_PROXY_HOP_COMPLETED',
  HopFailed: 'CONNECT_PROXY_HOP_FAILED',
  Error: 'CONNECT_PROXY_ERROR',
} as const

export type ConnectProxyE2eIssueCode =
  (typeof ConnectProxyE2eIssueCode)[keyof typeof ConnectProxyE2eIssueCode]

export const UraQuoteE2eIssueCode = {
  Completed: 'URA_QUOTE_COMPLETED',
  Empty: 'URA_QUOTE_EMPTY',
  Failed: 'URA_QUOTE_FAILED',
} as const

export type UraQuoteE2eIssueCode = (typeof UraQuoteE2eIssueCode)[keyof typeof UraQuoteE2eIssueCode]

export const GatingE2eIssueCode = {
  Completed: 'GATING_COMPLETED',
  Failed: 'GATING_FAILED',
} as const

export type GatingE2eIssueCode = (typeof GatingE2eIssueCode)[keyof typeof GatingE2eIssueCode]

export const StatsigE2eIssueCode = {
  Completed: 'STATSIG_COMPLETED',
  Failed: 'STATSIG_FAILED',
} as const

export type StatsigE2eIssueCode = (typeof StatsigE2eIssueCode)[keyof typeof StatsigE2eIssueCode]

export const TradingApiE2eIssueCode = {
  QuoteCompleted: 'TRADING_QUOTE_COMPLETED',
  QuoteFailed: 'TRADING_QUOTE_FAILED',
  SwapCompleted: 'TRADING_SWAP_COMPLETED',
  SwapFailed: 'TRADING_SWAP_FAILED',
  LpCompleted: 'TRADING_LP_COMPLETED',
  LpFailed: 'TRADING_LP_FAILED',
  CheckDelegationCompleted: 'TRADING_CHECK_DELEGATION_COMPLETED',
  CheckDelegationFailed: 'TRADING_CHECK_DELEGATION_FAILED',
} as const

export type TradingApiE2eIssueCode =
  (typeof TradingApiE2eIssueCode)[keyof typeof TradingApiE2eIssueCode]

/** Local Permit2 REST (`/api/permit2/*`) — diary codes for Playwright backend-request snapshots. */
export const Permit2E2eIssueCode = {
  BootstrapCompleted: 'PERMIT2_BOOTSTRAP_COMPLETED',
  BootstrapFailed: 'PERMIT2_BOOTSTRAP_FAILED',
  HealthCompleted: 'PERMIT2_HEALTH_COMPLETED',
  HealthFailed: 'PERMIT2_HEALTH_FAILED',
  ListCompleted: 'PERMIT2_LIST_COMPLETED',
  ListFailed: 'PERMIT2_LIST_FAILED',
  SubmitCompleted: 'PERMIT2_SUBMIT_COMPLETED',
  SubmitFailed: 'PERMIT2_SUBMIT_FAILED',
  StatusCompleted: 'PERMIT2_STATUS_COMPLETED',
  StatusFailed: 'PERMIT2_STATUS_FAILED',
  ReusableCompleted: 'PERMIT2_REUSABLE_COMPLETED',
  ReusableFailed: 'PERMIT2_REUSABLE_FAILED',
} as const

export type Permit2E2eIssueCode = (typeof Permit2E2eIssueCode)[keyof typeof Permit2E2eIssueCode]
