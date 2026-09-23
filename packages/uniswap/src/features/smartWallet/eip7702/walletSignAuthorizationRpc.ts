import type { WalletClient } from 'viem'

export const WALLET_SIGN_AUTHORIZATION_UNAVAILABLE_MESSAGE =
  'Your wallet does not support EIP-7702 authorization signing. Connect with Uniswap Wallet extension or update your wallet.'

/**
 * Wallet EIP-1193 JSON-RPC surface for methods outside viem's typed schema
 * (e.g. `wallet_signAuthorization`). Mirrors `AppJsonRpcProvider.perform(method, params)`
 * in apps/web/src/rpc/AppJsonRpcProvider.ts for chain reads.
 */
export interface WalletEip1193JsonRpc {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
}

/** JSON-RPC -32601: method not found */
const JSON_RPC_METHOD_NOT_FOUND = -32601
/** JSON-RPC -32602: invalid params — method exists but args were rejected */
const JSON_RPC_INVALID_PARAMS = -32602
/** EIP-1193 user rejected request */
const EIP1193_USER_REJECTED = 4001
/** EIP-1193 resource unavailable / request already pending */
const EIP1193_RESOURCE_UNAVAILABLE = -32002
/** JSON-RPC internal error */
const JSON_RPC_INTERNAL_ERROR = -32603

export type WalletSignAuthorizationProbeOutcome = 'unsupported' | 'supported' | 'transient'

export function walletClientSupportsJsonRpcRequest(
  walletClient: WalletClient | undefined,
): walletClient is WalletClient & WalletEip1193JsonRpc {
  return Boolean(walletClient && typeof walletClient.request === 'function')
}

/**
 * Dispatch a wallet JSON-RPC call by method name (same contract as AppJsonRpcProvider.perform).
 */
export async function performWalletJsonRpc(
  walletClient: WalletClient | undefined,
  method: string,
  params?: unknown[],
): Promise<unknown> {
  if (!walletClientSupportsJsonRpcRequest(walletClient)) {
    throw new Error(`Wallet cannot perform ${method}`)
  }
  return (walletClient as WalletEip1193JsonRpc).request({ method, params })
}

function collectErrorMessages(error: unknown, depth = 0): string[] {
  if (depth > 6 || error == null) {
    return []
  }
  const parts: string[] = []
  if (typeof error === 'string') {
    parts.push(error)
    return parts
  }
  if (typeof error !== 'object') {
    return parts
  }
  const record = error as {
    message?: unknown
    shortMessage?: unknown
    name?: unknown
    cause?: unknown
    data?: { originalError?: unknown; message?: unknown }
  }
  if (typeof record.message === 'string') {
    parts.push(record.message)
  }
  if (typeof record.shortMessage === 'string') {
    parts.push(record.shortMessage)
  }
  if (typeof record.name === 'string') {
    parts.push(record.name)
  }
  if (typeof record.data?.message === 'string') {
    parts.push(record.data.message)
  }
  parts.push(...collectErrorMessages(record.cause, depth + 1))
  parts.push(...collectErrorMessages(record.data?.originalError, depth + 1))
  return parts
}

function coerceJsonRpcErrorCode(code: unknown): number | undefined {
  if (typeof code === 'number' && Number.isFinite(code)) {
    return code
  }
  if (typeof code === 'string') {
    const trimmed = code.trim()
    if (/^-?\d+$/.test(trimmed)) {
      return Number(trimmed)
    }
  }
  return undefined
}

/** Walk provider/viem wrappers (`cause`, `data.originalError`) for a JSON-RPC numeric code. */
export function getJsonRpcErrorCode(error: unknown, depth = 0): number | undefined {
  if (depth > 6 || error == null || typeof error !== 'object') {
    return undefined
  }
  const record = error as { code?: unknown; cause?: unknown; data?: { originalError?: unknown } }
  const direct = coerceJsonRpcErrorCode(record.code)
  if (direct !== undefined) {
    return direct
  }
  return (
    getJsonRpcErrorCode(record.cause, depth + 1) ??
    getJsonRpcErrorCode(record.data?.originalError, depth + 1)
  )
}

function messageIndicatesMethodMissing(message: string): boolean {
  const lower = message.toLowerCase()
  if (lower.includes('methodnotfound') || lower.includes('method not found')) {
    return true
  }
  return (
    lower.includes('wallet_signauthorization') &&
    (lower.includes('does not exist') ||
      lower.includes('not available') ||
      lower.includes('method not found'))
  )
}

/**
 * Classify wallet_signAuthorization failures for capability / signing UX.
 *
 * - unsupported: method does not exist (-32601 / MethodNotFound)
 * - supported: method exists (-32602, user reject, unauthorized)
 * - transient: network / timeout / pending / internal / unknown — do not cache as supported
 */
export function classifyWalletSignAuthorizationRpcError(
  error: unknown,
): WalletSignAuthorizationProbeOutcome {
  const code = getJsonRpcErrorCode(error)
  if (code === JSON_RPC_METHOD_NOT_FOUND) {
    return 'unsupported'
  }
  if (code === JSON_RPC_INVALID_PARAMS || code === EIP1193_USER_REJECTED) {
    return 'supported'
  }
  if (code === EIP1193_RESOURCE_UNAVAILABLE || code === JSON_RPC_INTERNAL_ERROR) {
    return 'transient'
  }

  const message = collectErrorMessages(error).join(' ')
  if (messageIndicatesMethodMissing(message)) {
    return 'unsupported'
  }

  const lower = message.toLowerCase()
  if (
    lower.includes('user rejected') ||
    lower.includes('user denied') ||
    lower.includes('unauthorized') ||
    lower.includes('invalid params')
  ) {
    return 'supported'
  }
  if (
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('econnreset') ||
    lower.includes('already pending')
  ) {
    return 'transient'
  }

  // Unknown provider errors must not be treated as permanent support.
  return 'transient'
}

/** Whether the wallet provider reports that `wallet_signAuthorization` is unavailable. */
export function isWalletSignAuthorizationUnavailableError(error: unknown): boolean {
  return classifyWalletSignAuthorizationRpcError(error) === 'unsupported'
}
