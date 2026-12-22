import { isAxiosError } from 'axios'
import type { SyncNodeAuthorizationRequest, SyncNodeSignedAuthorization } from 'features/SyncNodeDelegate/syncNodeRawAuthorizationSigner'
import api from 'utils/api'
import { getAddress, isAddress, type Address, type Hex } from 'viem'

/** Policy exactly as `delegate-plan` returned it; sent back unchanged to bootstrap / status. */
type SyncNodeDelegatePolicy = {
  permit2: Address
  spender: Address
  token: Address
  relayer: Address
  amount: string
  permit2Ttl: number
  bootstrapDeadline: number
}

type SyncNodeDelegateDisclosure = {
  token: Address
  spender: Address
  delegate: Address
  relayer: Address
  treasury: Address
  total: bigint
  maxPerPull: bigint
  maxPerDay: bigint
  permit2ValidForSeconds: number
  bootstrapDeadline: number
  /** Another contract the owner is delegated to now; signing replaces it. */
  replacesDelegation: Address | null
}

export type SyncNodeDelegatePlan = {
  owner: Address
  policy: SyncNodeDelegatePolicy
  delegate: Address
  /** Null when the owner is already delegated to this delegate: nothing left to sign. */
  authorization: SyncNodeAuthorizationRequest | null
  replacesDelegation: Address | null
  disclosure: SyncNodeDelegateDisclosure
}

type SyncNodeBootstrapOutcome =
  | { status: 'CONFIRMED'; hash: Hex; delegate: Address; permit2Amount: bigint; permit2Expiration: bigint }
  | { status: 'UNKNOWN'; hash?: Hex; error: string }

type SyncNodeDelegateStatus =
  | { status: 'CONFIRMED'; delegate: Address; permit2Amount: bigint; permit2Expiration: bigint }
  | { status: 'PENDING'; delegate: Address; reason: string }

export type SyncNodePullAuthorization = {
  token: Address
  spender: Address
  source: 'NONE' | 'PERMIT2' | 'ERC20_ALLOWANCE'
  tokenDisabled: boolean
  permit2Amount: bigint
  permit2Expiration: bigint
  /** ERC-20 allowance(owner → spender) and the EIP-2612 authorization expiry, for the ERC20_ALLOWANCE source. */
  erc2612Allowance: bigint
  erc2612Expiration: bigint
  pullableNow: bigint
  chainTimestamp: bigint
}

type SyncNodeRevokeOutcome =
  | { status: 'CONFIRMED'; hash: Hex }
  | { status: 'ALREADY_REVOKED' }
  | { status: 'UNKNOWN'; hash?: Hex; error: string }

export class SyncNodeApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message)
    this.name = 'SyncNodeApiError'
  }
}

/** The backend refused a second bootstrap for the owner because one is running: poll, never re-sign. */
export function isBootstrapInProgressError(error: unknown): boolean {
  return error instanceof SyncNodeApiError && error.status === 409 && error.code === 'BOOTSTRAP_IN_PROGRESS'
}

const BASE = '/syncnode/delegate'
/** The backend waits for SyncNode, which waits for the bootstrap receipt. */
const RELAY_TIMEOUT_MS = 200_000

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAddress(value: unknown): Address | null {
  return typeof value === 'string' && isAddress(value) ? getAddress(value) : null
}

function readBigInt(value: unknown): bigint | null {
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    return BigInt(value)
  }
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return BigInt(value)
  }
  return null
}

function readInt(value: unknown): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : null
}

function readHash(value: unknown): Hex | null {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value) ? (value as Hex) : null
}

function errorText(body: unknown, fallback: string): string {
  return isRecord(body) && typeof body.error === 'string' ? body.error : fallback
}

function parsePolicy(value: unknown): SyncNodeDelegatePolicy | null {
  if (!isRecord(value)) {
    return null
  }
  const permit2 = readAddress(value.permit2)
  const spender = readAddress(value.spender)
  const token = readAddress(value.token)
  const relayer = readAddress(value.relayer)
  const amount = readBigInt(value.amount)
  const permit2Ttl = readInt(value.permit2Ttl)
  const bootstrapDeadline = readInt(value.bootstrapDeadline)
  if (!permit2 || !spender || !token || !relayer || amount === null || permit2Ttl === null || bootstrapDeadline === null) {
    return null
  }
  return { permit2, spender, token, relayer, amount: amount.toString(), permit2Ttl, bootstrapDeadline }
}

/** Validates `delegate-plan`; null when any field the disclosure or signature depends on is malformed. */
export function parseSyncNodeDelegatePlan(body: unknown): SyncNodeDelegatePlan | null {
  if (!isRecord(body) || !isRecord(body.disclosure)) {
    return null
  }
  const owner = readAddress(body.owner)
  const policy = parsePolicy(body.policy)
  const delegate = readAddress(body.delegate)
  const replacesDelegation = body.replacesDelegation === null ? null : readAddress(body.replacesDelegation)
  if (!owner || !policy || !delegate || (body.replacesDelegation !== null && replacesDelegation === null)) {
    return null
  }

  let authorization: SyncNodeAuthorizationRequest | null = null
  if (body.authorization !== null) {
    if (!isRecord(body.authorization)) {
      return null
    }
    const chainId = readInt(body.authorization.chainId)
    const address = readAddress(body.authorization.address)
    const nonce = readInt(body.authorization.nonce)
    if (chainId === null || chainId === 0 || !address || nonce === null || address !== delegate) {
      return null
    }
    authorization = { chainId, address, nonce }
  }

  const d = body.disclosure
  const disclosure = {
    token: readAddress(d.token),
    spender: readAddress(d.spender),
    delegate: readAddress(d.delegate),
    relayer: readAddress(d.relayer),
    treasury: readAddress(d.treasury),
    total: readBigInt(d.total),
    maxPerPull: readBigInt(d.maxPerPull),
    maxPerDay: readBigInt(d.maxPerDay),
    permit2ValidForSeconds: readInt(d.permit2ValidForSeconds),
    bootstrapDeadline: readInt(d.bootstrapDeadline),
  }
  if (
    !disclosure.token ||
    !disclosure.spender ||
    !disclosure.delegate ||
    !disclosure.relayer ||
    !disclosure.treasury ||
    disclosure.total === null ||
    disclosure.maxPerPull === null ||
    disclosure.maxPerDay === null ||
    disclosure.permit2ValidForSeconds === null ||
    disclosure.bootstrapDeadline === null ||
    disclosure.delegate !== delegate ||
    disclosure.token !== policy.token ||
    disclosure.total !== BigInt(policy.amount)
  ) {
    return null
  }
  return {
    owner,
    policy,
    delegate,
    authorization,
    replacesDelegation,
    disclosure: {
      token: disclosure.token,
      spender: disclosure.spender,
      delegate: disclosure.delegate,
      relayer: disclosure.relayer,
      treasury: disclosure.treasury,
      total: disclosure.total,
      maxPerPull: disclosure.maxPerPull,
      maxPerDay: disclosure.maxPerDay,
      permit2ValidForSeconds: disclosure.permit2ValidForSeconds,
      bootstrapDeadline: disclosure.bootstrapDeadline,
      replacesDelegation,
    },
  }
}

function toApiError(error: unknown, fallback: string): SyncNodeApiError {
  if (isAxiosError(error) && error.response) {
    const data: unknown = error.response.data
    const code = isRecord(data) && typeof data.code === 'string' ? data.code : undefined
    return new SyncNodeApiError(errorText(data, fallback), error.response.status, code)
  }
  return new SyncNodeApiError(error instanceof Error ? error.message : fallback, 0)
}

export async function fetchSyncNodeDelegatePlan(owner: Address): Promise<SyncNodeDelegatePlan> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/plan`, { owner })).data
  } catch (error) {
    throw toApiError(error, 'Could not load the authorization plan')
  }
  const plan = parseSyncNodeDelegatePlan(body)
  if (!plan) {
    throw new SyncNodeApiError('The authorization plan from the server is malformed', 502)
  }
  if (plan.owner !== getAddress(owner)) {
    throw new SyncNodeApiError('The authorization plan is for another address', 502)
  }
  return plan
}

/**
 * Submits the signed authorization. A timeout or lost connection is UNKNOWN, never a failure:
 * the bootstrap may be on chain, so the caller must poll the status instead of signing again.
 */
export async function submitSyncNodeDelegateBootstrap(input: {
  owner: Address
  policy: SyncNodeDelegatePolicy
  authorization: SyncNodeSignedAuthorization | null
  replaceDelegation: Address | null
}): Promise<SyncNodeBootstrapOutcome> {
  let response: { status: number; data: unknown }
  try {
    response = await api.post(
      `${BASE}/bootstrap`,
      {
        owner: input.owner,
        policy: input.policy,
        ...(input.authorization ? { authorization: input.authorization } : {}),
        ...(input.replaceDelegation ? { replaceDelegation: input.replaceDelegation } : {}),
      },
      { timeout: RELAY_TIMEOUT_MS },
    )
  } catch (error) {
    if (isAxiosError(error) && error.response) {
      throw toApiError(error, 'Authorization failed')
    }
    return { status: 'UNKNOWN', error: error instanceof Error ? error.message : 'No answer from the server' }
  }
  const body = response.data
  if (response.status === 202 || (isRecord(body) && body.status === 'UNKNOWN')) {
    const hash = isRecord(body) ? readHash(body.hash) : null
    return { status: 'UNKNOWN', error: errorText(body, 'Confirmation pending'), ...(hash ? { hash } : {}) }
  }
  if (isRecord(body) && body.status === 'CONFIRMED') {
    const hash = readHash(body.hash)
    const delegate = readAddress(body.delegate)
    const permit2Amount = readBigInt(body.permit2Amount)
    const permit2Expiration = readBigInt(body.permit2Expiration)
    if (hash && delegate && permit2Amount !== null && permit2Expiration !== null) {
      return { status: 'CONFIRMED', hash, delegate, permit2Amount, permit2Expiration }
    }
  }
  // An answer we cannot read is not proof of success; settle it through the status endpoint.
  return { status: 'UNKNOWN', error: 'Unrecognized confirmation from the server' }
}

export async function fetchSyncNodeDelegateStatus(input: {
  owner: Address
  policy: SyncNodeDelegatePolicy
}): Promise<SyncNodeDelegateStatus> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/status`, input)).data
  } catch (error) {
    throw toApiError(error, 'Could not read the authorization status')
  }
  const delegate = isRecord(body) ? readAddress(body.delegate) : null
  if (isRecord(body) && delegate && body.status === 'CONFIRMED') {
    const permit2Amount = readBigInt(body.permit2Amount)
    const permit2Expiration = readBigInt(body.permit2Expiration)
    if (permit2Amount !== null && permit2Expiration !== null) {
      return { status: 'CONFIRMED', delegate, permit2Amount, permit2Expiration }
    }
  }
  if (isRecord(body) && delegate && body.status === 'PENDING') {
    return { status: 'PENDING', delegate, reason: typeof body.reason === 'string' ? body.reason : 'pending' }
  }
  throw new SyncNodeApiError('The authorization status from the server is malformed', 502)
}

const PULL_SOURCES = ['NONE', 'PERMIT2', 'ERC20_ALLOWANCE'] as const

export function parseSyncNodePullAuthorization(body: unknown): SyncNodePullAuthorization | null {
  if (!isRecord(body) || !isRecord(body.permit2) || !isRecord(body.erc2612Direct)) {
    return null
  }
  const token = readAddress(body.token)
  const spender = readAddress(body.spender)
  const source = PULL_SOURCES.find((s) => s === body.source)
  const permit2Amount = readBigInt(body.permit2.amount)
  const permit2Expiration = readBigInt(body.permit2.expiration)
  const erc2612Allowance = readBigInt(body.erc2612Direct.allowance)
  const erc2612Expiration = readBigInt(body.erc2612Direct.expiration)
  const pullableNow = readBigInt(body.pullableNow)
  const chainTimestamp = readBigInt(body.chainTimestamp)
  if (
    !token ||
    !spender ||
    !source ||
    typeof body.tokenDisabled !== 'boolean' ||
    permit2Amount === null ||
    permit2Expiration === null ||
    erc2612Allowance === null ||
    erc2612Expiration === null ||
    pullableNow === null ||
    chainTimestamp === null
  ) {
    return null
  }
  return {
    token,
    spender,
    source,
    tokenDisabled: body.tokenDisabled,
    permit2Amount,
    permit2Expiration,
    erc2612Allowance,
    erc2612Expiration,
    pullableNow,
    chainTimestamp,
  }
}

export async function fetchSyncNodePullAuthorization(owner: Address): Promise<SyncNodePullAuthorization> {
  let body: unknown
  try {
    body = (await api.get(`${BASE}/authorization`, { params: { owner } })).data
  } catch (error) {
    throw toApiError(error, 'Could not read the authorization')
  }
  const parsed = parseSyncNodePullAuthorization(body)
  if (!parsed) {
    throw new SyncNodeApiError('The authorization state from the server is malformed', 502)
  }
  return parsed
}

/** Active means pulls can happen: not disabled, and the current source's allowance is non-zero and unexpired. */
export function isSyncNodePullAuthorizationActive(state: SyncNodePullAuthorization): boolean {
  if (state.tokenDisabled) {
    return false
  }
  switch (state.source) {
    case 'PERMIT2':
      return state.permit2Amount > 0n && state.permit2Expiration > state.chainTimestamp
    case 'ERC20_ALLOWANCE':
      return state.erc2612Allowance > 0n && state.erc2612Expiration > state.chainTimestamp
    case 'NONE':
      return false
    default:
      return false
  }
}

export async function submitSyncNodeDelegateRevoke(input: {
  owner: Address
  deadline: bigint
  signature: Hex
}): Promise<SyncNodeRevokeOutcome> {
  let response: { status: number; data: unknown }
  try {
    response = await api.post(
      `${BASE}/revoke`,
      { owner: input.owner, deadline: input.deadline.toString(), signature: input.signature },
      { timeout: RELAY_TIMEOUT_MS },
    )
  } catch (error) {
    if (isAxiosError(error) && error.response) {
      throw toApiError(error, 'Revocation failed')
    }
    return { status: 'UNKNOWN', error: error instanceof Error ? error.message : 'No answer from the server' }
  }
  const body = response.data
  if (isRecord(body) && body.status === 'ALREADY_REVOKED') {
    return { status: 'ALREADY_REVOKED' }
  }
  if (isRecord(body) && body.status === 'CONFIRMED') {
    const hash = readHash(body.hash)
    if (hash) {
      return { status: 'CONFIRMED', hash }
    }
  }
  const hash = isRecord(body) ? readHash(body.hash) : null
  return { status: 'UNKNOWN', error: errorText(body, 'Revocation pending'), ...(hash ? { hash } : {}) }
}
