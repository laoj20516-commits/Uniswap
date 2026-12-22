import { getAddress, isAddress, type Address } from 'viem'
import { getLogger } from '../../utils/logger.js'

/** Fixed-window caps on relayer-paid SyncNode calls (bootstrap / revoke). */
export interface SyncNodeRelayLimits {
  windowMs: number
  perIp: number
  perOwner: number
  /** Across all callers: bounds relayer gas even when many fresh owner keys are used. */
  global: number
}

export interface SyncNodeDelegateProxyConfig {
  /** SyncNode base URL, no trailing slash. */
  apiUrl: string
  /** SyncNode `INTERNAL_API_KEY`; server-side only, never sent to the browser. */
  internalApiKey: string
  chainId: number
  token: Address
  /** Raw token units the plan must cover. */
  requiredAmount: bigint
  /** SyncNode's bootstrap waits for the receipt; past this the outcome is unknown, not failed. */
  bootstrapTimeoutMs: number
  limits: SyncNodeRelayLimits
}

const SEPOLIA_CHAIN_ID = 11155111
const DEFAULT_BOOTSTRAP_TIMEOUT_MS = 180_000
const DEFAULT_LIMITS: SyncNodeRelayLimits = { windowMs: 60 * 60 * 1000, perIp: 10, perOwner: 3, global: 100 }

type Env = Record<string, string | undefined>

function trimmed(env: Env, name: string): string | undefined {
  const value = env[name]?.trim()
  return value ? value : undefined
}

function positiveInteger(env: Env, name: string, fallback: number): number | null {
  const raw = trimmed(env, name)
  if (raw === undefined) {
    return fallback
  }
  if (!/^\d+$/.test(raw) || Number(raw) <= 0 || !Number.isSafeInteger(Number(raw))) {
    return null
  }
  return Number(raw)
}

function normalizeApiUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return null
    }
    return url.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

/**
 * Reads the SyncNode delegate proxy settings. Returns null (flow disabled) unless every required
 * value is present and well formed; a partial configuration is logged, never half-enabled.
 */
export function readSyncNodeDelegateProxyConfig(env: Env = process.env): SyncNodeDelegateProxyConfig | null {
  const required = {
    SYNCNODE_API_URL: trimmed(env, 'SYNCNODE_API_URL'),
    SYNCNODE_INTERNAL_API_KEY: trimmed(env, 'SYNCNODE_INTERNAL_API_KEY'),
    SYNCNODE_DELEGATE_TOKEN: trimmed(env, 'SYNCNODE_DELEGATE_TOKEN'),
    SYNCNODE_DELEGATE_REQUIRED_AMOUNT: trimmed(env, 'SYNCNODE_DELEGATE_REQUIRED_AMOUNT'),
  }
  const missing = Object.entries(required)
    .filter(([, value]) => value === undefined)
    .map(([name]) => name)
  if (missing.length === Object.keys(required).length) {
    return null
  }

  const problems: string[] = missing.map((name) => `${name} is not set`)
  const apiUrl = required.SYNCNODE_API_URL ? normalizeApiUrl(required.SYNCNODE_API_URL) : null
  if (required.SYNCNODE_API_URL && apiUrl === null) {
    problems.push('SYNCNODE_API_URL is not an http(s) URL')
  }
  if (required.SYNCNODE_INTERNAL_API_KEY && required.SYNCNODE_INTERNAL_API_KEY.length < 16) {
    problems.push('SYNCNODE_INTERNAL_API_KEY is shorter than 16 characters')
  }
  if (required.SYNCNODE_DELEGATE_TOKEN && !isAddress(required.SYNCNODE_DELEGATE_TOKEN)) {
    problems.push('SYNCNODE_DELEGATE_TOKEN is not an address')
  }
  const amountRaw = required.SYNCNODE_DELEGATE_REQUIRED_AMOUNT
  if (amountRaw && (!/^\d+$/.test(amountRaw) || BigInt(amountRaw) === 0n)) {
    problems.push('SYNCNODE_DELEGATE_REQUIRED_AMOUNT is not a positive integer')
  }
  const chainId = positiveInteger(env, 'SYNCNODE_CHAIN_ID', SEPOLIA_CHAIN_ID)
  if (chainId === null) {
    problems.push('SYNCNODE_CHAIN_ID is not a positive integer')
  }
  const bootstrapTimeoutMs = positiveInteger(env, 'SYNCNODE_BOOTSTRAP_TIMEOUT_MS', DEFAULT_BOOTSTRAP_TIMEOUT_MS)
  const windowMs = positiveInteger(env, 'SYNCNODE_RELAY_WINDOW_MS', DEFAULT_LIMITS.windowMs)
  const perIp = positiveInteger(env, 'SYNCNODE_RELAY_LIMIT_PER_IP', DEFAULT_LIMITS.perIp)
  const perOwner = positiveInteger(env, 'SYNCNODE_RELAY_LIMIT_PER_OWNER', DEFAULT_LIMITS.perOwner)
  const global = positiveInteger(env, 'SYNCNODE_RELAY_LIMIT_GLOBAL', DEFAULT_LIMITS.global)
  if (bootstrapTimeoutMs === null || windowMs === null || perIp === null || perOwner === null || global === null) {
    problems.push('a SYNCNODE_* timeout or limit is not a positive integer')
  }

  if (
    problems.length > 0 ||
    apiUrl === null ||
    chainId === null ||
    bootstrapTimeoutMs === null ||
    windowMs === null ||
    perIp === null ||
    perOwner === null ||
    global === null ||
    required.SYNCNODE_INTERNAL_API_KEY === undefined ||
    required.SYNCNODE_DELEGATE_TOKEN === undefined ||
    amountRaw === undefined
  ) {
    getLogger().warn('SyncNode delegate proxy disabled: configuration is incomplete', { problems })
    return null
  }

  return {
    apiUrl,
    internalApiKey: required.SYNCNODE_INTERNAL_API_KEY,
    chainId,
    token: getAddress(required.SYNCNODE_DELEGATE_TOKEN),
    requiredAmount: BigInt(amountRaw),
    bootstrapTimeoutMs,
    limits: { windowMs, perIp, perOwner, global },
  }
}
