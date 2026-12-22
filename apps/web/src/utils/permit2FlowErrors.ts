import { UserRejectedRequestError } from 'viem'

/** Shown in UI when the user dismisses or rejects the wallet signature prompt (Permit2 / EIP-712). */
export const PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE = '您已取消签名'

/**
 * Single source of truth for `throw new Error(...)` messages in:
 * `useWalletFlow.start`, `usePermit2Sign.sign`, `Permit2Context.assertReady`.
 * New preconditions: add a key here, then `throw new Error(PERMIT2_FLOW_PRECONDITION_MESSAGES.… )`.
 *
 * Missing-Provider is separate: `usePermit2Context` throws `Permit2MissingProviderError` from
 * `contexts/Permit2Context` (use `isPermit2MissingProviderError` in error reporting, not flow helpers).
 */
export const PERMIT2_FLOW_PRECONDITION_MESSAGES = {
  CONNECT_WALLET_CN: '请先连接钱包',
  CSRF_TOKEN_FAILED: '获取 CSRF Token 失败',
  FLOW_START_TIMEOUT: '钱包签名请求超时，请确认钱包弹窗后重试',
  WALLET_REQUEST_PENDING: '钱包请求正在处理中，请先完成钱包弹窗中的上一次操作',
  /** App/wagmi chainId ≠ MetaMask eth_chainId (e.g. EIP-712 domain 43114 vs wallet 1). */
  CHAIN_ID_MISMATCH:
    '钱包当前网络与应用网络不一致，请在钱包中切换到应用所选网络后再试',
  WALLET_NOT_CONNECTED: 'WALLET_NOT_CONNECTED',
  WALLET_NOT_READY: 'WALLET_NOT_READY',
  INVALID_TOKEN_ADDRESS: 'INVALID_TOKEN_ADDRESS',
  INVALID_SPENDER_ADDRESS: 'INVALID_SPENDER_ADDRESS',
  INVALID_AMOUNT: 'INVALID_AMOUNT',
  PUBLIC_CLIENT_NOT_READY: 'PUBLIC_CLIENT_NOT_READY',
  FAILED_TO_FETCH_NONCE: 'FAILED_TO_FETCH_NONCE',
} as const

/** Derived set for `isExpectedPermit2FlowBusinessError` — do not duplicate strings elsewhere. */
export const PERMIT2_EXPECTED_FLOW_ERROR_MESSAGES: ReadonlySet<string> = new Set(
  Object.values(PERMIT2_FLOW_PRECONDITION_MESSAGES),
)

export function isExpectedPermit2FlowBusinessError(err: unknown): boolean {
  if (!(err instanceof Error) || !err.message) {
    return false
  }
  return PERMIT2_EXPECTED_FLOW_ERROR_MESSAGES.has(err.message)
}

/** Safe one-line string for logs (no stack). */
export function getPermit2FlowErrorMessageOnly(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message
  }
  return String(err)
}

function readNumericCode(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') {
    return undefined
  }
  const { code } = err as { code?: unknown }
  return typeof code === 'number' ? code : undefined
}

/**
 * True when the wallet/provider reported a user-initiated rejection (EIP-1193 4001, viem type, or common English copy).
 * Does not treat generic RPC failures as rejection.
 */
export function isUserRejectedWalletError(err: unknown): boolean {
  if (err instanceof UserRejectedRequestError) {
    return true
  }
  if (readNumericCode(err) === 4001) {
    return true
  }
  if (!(err instanceof Error)) {
    return false
  }
  if (err.name === 'UserRejectedRequestError') {
    return true
  }
  const msg = err.message
  const lower = msg.toLowerCase()
  if (/user rejected|user denied|rejected the request|denied message signature|denied transaction signature/i.test(msg)) {
    return true
  }
  if (lower === 'user_rejected' || /^user_?reject/i.test(msg)) {
    return true
  }
  return false
}

export function isWalletRequestPendingError(err: unknown): boolean {
  if (readNumericCode(err) === -32002) {
    return true
  }
  if (!(err instanceof Error)) {
    return false
  }
  const lower = err.message.toLowerCase()
  return lower.includes('already pending') || lower.includes('request of type')
}

/** Maps known wallet outcomes to product copy; otherwise returns the original Error.message or a generic fallback. */
export function getPermit2FlowUserFacingMessage(err: unknown): string {
  if (isUserRejectedWalletError(err)) {
    return PERMIT2_USER_CANCELLED_SIGNATURE_MESSAGE
  }
  if (isWalletRequestPendingError(err)) {
    return PERMIT2_FLOW_PRECONDITION_MESSAGES.WALLET_REQUEST_PENDING
  }
  if (err instanceof Error && err.message) {
    return err.message
  }
  return '未知错误'
}
