import { isAxiosError } from 'axios'
import { SyncNodeApiError } from 'features/SyncNodeDelegate/syncNodeDelegateApi'
import {
  SYNCNODE_ENTRY_POINT_V07,
  controlledAccountCodeHash,
  controlledAccountEmergencyExit,
  controlledAccountFactoryData,
  predictControlledAccount,
} from 'features/SyncNodePermit2/controlled4337Account'
import api from 'utils/api'
import { getAddress, isAddress, type Address, type Hex } from 'viem'

/** What each call of the authorization batch does, in the order the batch runs them. */
type SyncNodeAccountCallKind = 'ERC20_APPROVE_ZERO' | 'ERC20_APPROVE_PERMIT2' | 'PERMIT2_APPROVE' | 'ACTIVATE'

const ACCOUNT_CALL_KINDS: readonly SyncNodeAccountCallKind[] = [
  'ERC20_APPROVE_ZERO',
  'ERC20_APPROVE_PERMIT2',
  'PERMIT2_APPROVE',
  'ACTIVATE',
]

/** One call of an ACCOUNT_BATCH plan; every call sends no ETH. */
export type SyncNodeAccountCall = {
  to: Address
  data: Hex
  kind: SyncNodeAccountCallKind
}

/**
 * Sponsored Approval Plan V2 (Level 2) as issued by the server. The connected EOA is the controller;
 * the execution account is its Controlled4337Account, which holds the tokens and the allowances and
 * runs `calls` in one UserOperation on EntryPoint v0.7, paid only by `expectedPaymaster`. The
 * account address, its deployment call and its code hash are re-derived here, never taken on trust.
 */
export type SyncNodeAccountBatch = {
  version: 2
  planHash: Hex
  policyId: string
  controller: Address
  executionAccount: Address
  accountFamily: 'ERC4337'
  accountImplementation: Address
  accountFactory: Address
  /** `createAccount(controller, 0)`: sent with `accountFactory` while the account has no code. */
  accountFactoryData: Hex
  accountCodeHash: Hex
  entryPoint: Address
  /** The only paymaster the account accepts. */
  expectedPaymaster: Address
  /** Permit2 allowance expiration the batch writes (unix seconds). */
  expiration: number
  createdAt: number
  expiresAt: number
  calls: SyncNodeAccountCall[]
  /** Whether the account had code when the plan was issued. */
  accountDeployed: boolean
  /** Token balance of the execution account at issue: what the spender can pull from. */
  accountTokenBalance: bigint
  /** Issued only with this plan; the paymaster gate refuses requests for the plan without it. */
  planToken: Hex
}

/**
 * Every method is gas-free for the owner. PERMIT2: the Permit2 allowance already covers the amount,
 * the owner signs a PermitSingle. ERC2612: one EIP-2612 permit straight to the spender.
 * ACCOUNT_BATCH: the owner signs one UserOperation (EIP-712) for its Controlled4337Account, paid by
 * the project paymaster and sent through the project's bundler endpoint (Direct4337).
 */
type SyncNodePermit2Method = 'PERMIT2' | 'ERC2612' | 'ACCOUNT_BATCH'

const PLAN_METHODS: readonly SyncNodePermit2Method[] = ['PERMIT2', 'ERC2612', 'ACCOUNT_BATCH']

/** Server-fixed terms of one authorization; every later step names it by `id` only. */
export type SyncNodePermit2Plan = {
  id: string
  owner: Address
  chainId: number
  token: Address
  permit2: Address
  spender: Address
  amount: bigint
  method: SyncNodePermit2Method
  treasury: Address
  maxPerPull: bigint
  maxPerDay: bigint
  permitTtlSeconds: number
  planExpiresAt: number
  /** The owner's ERC-20 allowance to Permit2 when the plan was made. */
  allowance: bigint
  /** Set exactly for ACCOUNT_BATCH. */
  accountBatch: SyncNodeAccountBatch | null
  /** Budget frozen by an earlier activation (null when this one sets it) and what this one adds. */
  lifetime: { frozenBudget: bigint | null; grantable: bigint }
  alreadyAuthorized: boolean
}

type SyncNodePermitSingle = {
  details: { token: Address; amount: bigint; expiration: number; nonce: number }
  spender: Address
  sigDeadline: bigint
}

/** The token's EIP-2612 `Permit` and its full EIP-712 domain, as the server built them. */
type SyncNodeErc2612Permit = {
  domain: { name: string; version: string; chainId: number; verifyingContract: Address }
  owner: Address
  spender: Address
  value: bigint
  nonce: bigint
  deadline: bigint
}

export type SyncNodePermit2Payload =
  | { method: 'PERMIT2'; planId: string; chainId: number; permit2: Address; permit: SyncNodePermitSingle }
  | { method: 'ERC2612'; planId: string; chainId: number; erc2612: SyncNodeErc2612Permit }

export type SyncNodePermit2ActivationStatus =
  | { status: 'NOT_STARTED' }
  | { status: 'QUEUED' }
  | { status: 'SUBMITTED'; hash: Hex }
  | { status: 'UNKNOWN'; hash?: Hex }
  | { status: 'CONFIRMED'; hash: Hex; grantedAmount: bigint }
  | { status: 'FAILED'; message: string; hash?: Hex }

const BASE = '/syncnode/permit2'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UINT48_MAX = 2 ** 48 - 1

type Json = Record<string, unknown>

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readAddress(value: unknown): Address | null {
  return typeof value === 'string' && isAddress(value) ? getAddress(value) : null
}

function readBigInt(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d+$/.test(value) ? BigInt(value) : null
}

function readInt(value: unknown, max = Number.MAX_SAFE_INTEGER): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null
}

function readHash(value: unknown): Hex | null {
  return typeof value === 'string' && /^0x[0-9a-fA-F]{64}$/.test(value) ? `0x${value.slice(2)}` : null
}

function readHexData(value: unknown): Hex | null {
  return typeof value === 'string' && value.length % 2 === 0 && /^0x[0-9a-fA-F]*$/.test(value)
    ? `0x${value.slice(2)}`
    : null
}

function lowerHex(value: Hex): Hex {
  return `0x${value.slice(2).toLowerCase()}`
}

function errorText(body: unknown, fallback: string): string {
  return isRecord(body) && typeof body.error === 'string' ? body.error : fallback
}

function toApiError(error: unknown, fallback: string): SyncNodeApiError {
  if (isAxiosError(error) && error.response) {
    const data: unknown = error.response.data
    const code = isRecord(data) && typeof data.code === 'string' ? data.code : undefined
    return new SyncNodeApiError(errorText(data, fallback), error.response.status, code)
  }
  return new SyncNodeApiError(error instanceof Error ? error.message : fallback, 0)
}

function parseAccountCall(value: unknown): SyncNodeAccountCall | null {
  if (!isRecord(value) || value.value !== '0x0') {
    return null
  }
  const to = readAddress(value.to)
  const data = readHexData(value.data)
  const kind = ACCOUNT_CALL_KINDS.find((k) => k === value.kind)
  return to && data && data !== '0x' && kind ? { to, data, kind } : null
}

/**
 * `undefined` when malformed or not a Level 2 plan this page can send; `null` when the plan has no
 * account batch. The controller must be the connected owner, and the execution account, its
 * deployment call and its code hash must be exactly what the named factory and implementation give
 * that controller on EntryPoint v0.7.
 */
function parseAccountBatch(value: unknown, owner: Address | null): SyncNodeAccountBatch | null | undefined {
  if (value === null) {
    return null
  }
  if (!owner || !isRecord(value) || !Array.isArray(value.calls) || value.calls.length === 0) {
    return undefined
  }
  const planHash = readHash(value.planHash)
  const policyId = typeof value.policyId === 'string' && value.policyId.length > 0 ? value.policyId : null
  const controller = readAddress(value.controller)
  const executionAccount = readAddress(value.executionAccount)
  const accountImplementation = readAddress(value.accountImplementation)
  const accountFactory = readAddress(value.accountFactory)
  const rawFactoryData = readHexData(value.accountFactoryData)
  const rawCodeHash = readHash(value.accountCodeHash)
  const accountFactoryData = rawFactoryData && lowerHex(rawFactoryData)
  const accountCodeHash = rawCodeHash && lowerHex(rawCodeHash)
  const entryPoint = readAddress(value.entryPoint)
  const expectedPaymaster = readAddress(value.expectedPaymaster)
  const expiration = readInt(value.expiration, UINT48_MAX)
  const createdAt = readInt(value.createdAt)
  const expiresAt = readInt(value.expiresAt)
  const accountTokenBalance = readBigInt(value.accountTokenBalance)
  const planToken = readHash(value.planToken)
  const calls = value.calls.map(parseAccountCall)
  const valid = calls.filter((call): call is SyncNodeAccountCall => call !== null)
  if (
    value.version !== 2 ||
    value.accountFamily !== 'ERC4337' ||
    !planHash ||
    !policyId ||
    controller !== owner ||
    !accountImplementation ||
    !accountFactory ||
    !accountFactoryData ||
    !accountCodeHash ||
    !executionAccount ||
    !expectedPaymaster ||
    entryPoint !== SYNCNODE_ENTRY_POINT_V07 ||
    executionAccount !== predictControlledAccount({ factory: accountFactory, implementation: accountImplementation, controller }) ||
    accountFactoryData !== lowerHex(controlledAccountFactoryData(controller)) ||
    accountCodeHash !== lowerHex(controlledAccountCodeHash(accountImplementation)) ||
    !expiration ||
    createdAt === null ||
    expiresAt === null ||
    expiresAt <= createdAt ||
    typeof value.accountDeployed !== 'boolean' ||
    accountTokenBalance === null ||
    !planToken ||
    valid.length !== calls.length
  ) {
    return undefined
  }
  return {
    version: 2,
    planHash,
    policyId,
    controller,
    executionAccount,
    accountFamily: 'ERC4337',
    accountImplementation,
    accountFactory,
    accountFactoryData,
    accountCodeHash,
    entryPoint,
    expectedPaymaster,
    expiration,
    createdAt,
    expiresAt,
    calls: valid,
    accountDeployed: value.accountDeployed,
    accountTokenBalance,
    planToken,
  }
}

/** Validates the plan body; null when any field the disclosure or a later step depends on is malformed. */
export function parseSyncNodePermit2Plan(body: unknown): SyncNodePermit2Plan | null {
  if (!isRecord(body) || !isRecord(body.lifetime)) {
    return null
  }
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : null
  const owner = readAddress(body.owner)
  const chainId = readInt(body.chainId)
  const token = readAddress(body.token)
  const permit2 = readAddress(body.permit2)
  const spender = readAddress(body.spender)
  const amount = readBigInt(body.amount)
  const method = PLAN_METHODS.find((m) => m === body.method)
  const treasury = readAddress(body.treasury)
  const maxPerPull = readBigInt(body.maxPerPull)
  const maxPerDay = readBigInt(body.maxPerDay)
  const permitTtlSeconds = readInt(body.permitTtlSeconds)
  const planExpiresAt = readInt(body.planExpiresAt)
  const allowance = readBigInt(body.allowance)
  const frozenBudget = body.lifetime.frozenBudget === null ? null : readBigInt(body.lifetime.frozenBudget)
  const grantable = readBigInt(body.lifetime.grantable)
  const accountBatch = parseAccountBatch(body.accountBatch, owner)
  if (
    !id ||
    !owner ||
    !chainId ||
    !token ||
    !permit2 ||
    !spender ||
    !amount ||
    !method ||
    !treasury ||
    maxPerPull === null ||
    maxPerDay === null ||
    !permitTtlSeconds ||
    planExpiresAt === null ||
    allowance === null ||
    (body.lifetime.frozenBudget !== null && frozenBudget === null) ||
    grantable === null ||
    typeof body.alreadyAuthorized !== 'boolean' ||
    accountBatch === undefined ||
    (method === 'ACCOUNT_BATCH') !== (accountBatch !== null)
  ) {
    return null
  }
  return {
    id,
    owner,
    chainId,
    token,
    permit2,
    spender,
    amount,
    method,
    treasury,
    maxPerPull,
    maxPerDay,
    permitTtlSeconds,
    planExpiresAt,
    allowance,
    accountBatch,
    lifetime: { frozenBudget, grantable },
    alreadyAuthorized: body.alreadyAuthorized,
  }
}

function parseErc2612Permit(value: unknown): SyncNodeErc2612Permit | null {
  if (!isRecord(value) || !isRecord(value.domain)) {
    return null
  }
  const { domain } = value
  const chainId = readInt(domain.chainId)
  const verifyingContract = readAddress(domain.verifyingContract)
  const owner = readAddress(value.owner)
  const spender = readAddress(value.spender)
  const amount = readBigInt(value.value)
  const nonce = readBigInt(value.nonce)
  const deadline = readBigInt(value.deadline)
  if (
    typeof domain.name !== 'string' ||
    typeof domain.version !== 'string' ||
    !chainId ||
    !verifyingContract ||
    !owner ||
    !spender ||
    !amount ||
    nonce === null ||
    deadline === null
  ) {
    return null
  }
  return {
    domain: { name: domain.name, version: domain.version, chainId, verifyingContract },
    owner,
    spender,
    value: amount,
    nonce,
    deadline,
  }
}

export function parseSyncNodePermit2Payload(body: unknown): SyncNodePermit2Payload | null {
  if (!isRecord(body)) {
    return null
  }
  const planId = typeof body.planId === 'string' && UUID.test(body.planId) ? body.planId : null
  const chainId = readInt(body.chainId)
  if (body.method === 'ERC2612') {
    const erc2612 = parseErc2612Permit(body.erc2612)
    return planId && chainId && erc2612 ? { method: 'ERC2612', planId, chainId, erc2612 } : null
  }
  if (body.method !== 'PERMIT2' || !isRecord(body.permit) || !isRecord(body.permit.details)) {
    return null
  }
  const { permit } = body
  const details = body.permit.details
  const permit2 = readAddress(body.permit2)
  const spender = readAddress(permit.spender)
  const sigDeadline = readBigInt(permit.sigDeadline)
  const token = readAddress(details.token)
  const amount = readBigInt(details.amount)
  const expiration = readInt(details.expiration, UINT48_MAX)
  const nonce = readInt(details.nonce, UINT48_MAX)
  if (!planId || !chainId || !permit2 || !spender || sigDeadline === null || !token || !amount || expiration === null || nonce === null) {
    return null
  }
  return {
    method: 'PERMIT2',
    planId,
    chainId,
    permit2,
    permit: { details: { token, amount, expiration, nonce }, spender, sigDeadline },
  }
}

/** Unreadable activation answers are UNKNOWN: they are never proof of success or failure. */
export function parseSyncNodePermit2Activation(body: unknown): SyncNodePermit2ActivationStatus {
  if (!isRecord(body)) {
    return { status: 'UNKNOWN' }
  }
  const hash = readHash(body.hash)
  switch (body.status) {
    case 'NOT_STARTED':
      return { status: 'NOT_STARTED' }
    case 'QUEUED':
      return { status: 'QUEUED' }
    case 'SUBMITTED':
      return hash ? { status: 'SUBMITTED', hash } : { status: 'QUEUED' }
    case 'CONFIRMED': {
      const grantedAmount = readBigInt(body.grantedAmount)
      return hash && grantedAmount !== null ? { status: 'CONFIRMED', hash, grantedAmount } : { status: 'UNKNOWN', ...(hash ? { hash } : {}) }
    }
    case 'FAILED':
      return {
        status: 'FAILED',
        message: typeof body.message === 'string' ? body.message : 'Activation failed',
        ...(hash ? { hash } : {}),
      }
    default:
      return { status: 'UNKNOWN', ...(hash ? { hash } : {}) }
  }
}

/** `reason` of an answer this page could not read: it proves neither acceptance nor refusal. */
export const SYNCNODE_RPC_MALFORMED = 'MALFORMED_RESPONSE'
/** SyncNode's bundler RPC: the bundler refused the operation's fees as below its current price. */
export const SYNCNODE_BUNDLER_FEE_TOO_LOW = 'FEE_TOO_LOW'

/**
 * A JSON-RPC error from the paymaster gate or the bundler endpoint; `reason` is the gate's or the
 * proxy's refusal code (absent for the bundler's own errors).
 */
export class SyncNodeRpcError extends Error {
  constructor(
    message: string,
    readonly reason?: string,
  ) {
    super(message)
    this.name = 'SyncNodeRpcError'
  }
}

/**
 * One JSON-RPC call through the backend: `paymaster` is the project paymaster gate (ERC-7677),
 * `bundler` the EntryPoint v0.7 bundler. Provider URLs and keys stay on the server.
 */
async function syncNodeRpc(endpoint: 'paymaster' | 'bundler', method: string, params: unknown[]): Promise<unknown> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/${endpoint}`, { jsonrpc: '2.0', id: 1, method, params })).data
  } catch (error) {
    if (isAxiosError(error) && isRecord(error.response?.data) && isRecord(error.response.data.error)) {
      body = error.response.data
    } else {
      throw toApiError(error, `The ${endpoint} could not be reached`)
    }
  }
  if (!isRecord(body)) {
    throw new SyncNodeRpcError(`The ${endpoint} answer is malformed`, SYNCNODE_RPC_MALFORMED)
  }
  if (isRecord(body.error)) {
    const { error } = body
    const reason = isRecord(error.data) && typeof error.data.reason === 'string' ? error.data.reason : undefined
    throw new SyncNodeRpcError(typeof error.message === 'string' ? error.message : `${method} failed`, reason)
  }
  if (!('result' in body)) {
    throw new SyncNodeRpcError(`The ${endpoint} answer to ${method} has no result`, SYNCNODE_RPC_MALFORMED)
  }
  return body.result
}

export function syncNodePaymasterRpc(method: string, params: unknown[]): Promise<unknown> {
  return syncNodeRpc('paymaster', method, params)
}

export function syncNodeBundlerRpc(method: string, params: unknown[]): Promise<unknown> {
  return syncNodeRpc('bundler', method, params)
}

/**
 * The server picks a gas-free method (owner permit first, then the Level 2 account batch); it
 * answers 422 `NO_SPONSORED_PATH` when there is none, never an owner-paid fallback.
 */
export async function createSyncNodePermit2Plan(input: { owner: Address; chainId: number }): Promise<SyncNodePermit2Plan> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/plan`, input)).data
  } catch (error) {
    throw toApiError(error, 'Could not create the authorization plan')
  }
  const plan = parseSyncNodePermit2Plan(body)
  if (!plan) {
    throw new SyncNodeApiError('The authorization plan from the server is malformed', 502)
  }
  if (plan.owner !== getAddress(input.owner) || plan.chainId !== input.chainId) {
    throw new SyncNodeApiError('The authorization plan is for another address or chain', 502)
  }
  return plan
}

export async function prepareSyncNodePermit2Permit(input: { planId: string; owner: Address }): Promise<SyncNodePermit2Payload> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/permit`, input)).data
  } catch (error) {
    throw toApiError(error, 'Could not prepare the signature request')
  }
  const payload = parseSyncNodePermit2Payload(body)
  if (!payload || payload.planId !== input.planId) {
    throw new SyncNodeApiError('The signature request from the server is malformed', 502)
  }
  return payload
}

/**
 * Submits the signature. A timeout or lost connection is UNKNOWN, never a failure: the relayer
 * may have broadcast, so the caller polls the status by plan id and never asks for a new signature.
 */
export async function activateSyncNodePermit2(input: {
  planId: string
  owner: Address
  signature: Hex
}): Promise<SyncNodePermit2ActivationStatus> {
  let body: unknown
  try {
    body = (await api.post(`${BASE}/activate`, input)).data
  } catch (error) {
    if (isAxiosError(error) && error.response && error.response.status < 500) {
      const refusal = toApiError(error, 'Activation was refused')
      // Another request for this plan is (or was) activating it: settle through the status.
      if (refusal.code === 'ACTIVATION_IN_PROGRESS' || refusal.code === 'SIGNATURE_MISMATCH') {
        return { status: 'UNKNOWN' }
      }
      throw refusal
    }
    return { status: 'UNKNOWN' }
  }
  return parseSyncNodePermit2Activation(body)
}

/**
 * The controller's Level 2 execution account and what it still exposes to the spender. The address is
 * re-derived from the named factory and implementation, and the exit call is rebuilt here: the
 * controller sends it from its own wallet, so it is never taken on trust.
 */
export type SyncNodeExecutionAccount =
  | { deployed: false; controller: Address; executionAccount: Address }
  | {
      deployed: true
      controller: Address
      executionAccount: Address
      token: Address
      spender: Address
      balance: bigint
      /** ERC-20 allowance(account → Permit2). */
      permit2TokenAllowance: bigint
      permit2Amount: bigint
      permit2Expiration: bigint
      remainingLifetime: bigint
      pullableNow: bigint
      tokenDisabled: boolean
      chainTimestamp: bigint
      emergencyExit: { to: Address; data: Hex }
    }

export function parseSyncNodeExecutionAccount(body: unknown, controller: Address): SyncNodeExecutionAccount | null {
  if (!isRecord(body) || typeof body.deployed !== 'boolean') {
    return null
  }
  const owner = readAddress(body.controller)
  const executionAccount = readAddress(body.executionAccount)
  const accountFactory = readAddress(body.accountFactory)
  const accountImplementation = readAddress(body.accountImplementation)
  if (
    owner !== getAddress(controller) ||
    !executionAccount ||
    !accountFactory ||
    !accountImplementation ||
    executionAccount !== predictControlledAccount({ factory: accountFactory, implementation: accountImplementation, controller: owner })
  ) {
    return null
  }
  if (!body.deployed) {
    return { deployed: false, controller: owner, executionAccount }
  }
  if (!isRecord(body.authorization) || !isRecord(body.emergencyExit)) {
    return null
  }
  const auth = body.authorization
  const token = readAddress(body.token)
  const spender = readAddress(body.spender)
  const balance = readBigInt(body.balance)
  const permit2TokenAllowance = readBigInt(body.permit2TokenAllowance)
  const permit2Amount = readBigInt(auth.permit2Amount)
  const permit2Expiration = readBigInt(auth.permit2Expiration)
  const remainingLifetime = readBigInt(auth.remainingLifetime)
  const pullableNow = readBigInt(auth.pullableNow)
  const chainTimestamp = readBigInt(auth.chainTimestamp)
  const exitTo = readAddress(body.emergencyExit.to)
  const exitData = readHexData(body.emergencyExit.data)
  if (
    !token ||
    !spender ||
    balance === null ||
    permit2TokenAllowance === null ||
    permit2Amount === null ||
    permit2Expiration === null ||
    remainingLifetime === null ||
    pullableNow === null ||
    chainTimestamp === null ||
    typeof auth.tokenDisabled !== 'boolean' ||
    body.emergencyExit.value !== '0' ||
    exitTo !== executionAccount ||
    !exitData
  ) {
    return null
  }
  const data = controlledAccountEmergencyExit({ token, spender })
  if (lowerHex(exitData) !== lowerHex(data)) {
    return null
  }
  return {
    deployed: true,
    controller: owner,
    executionAccount,
    token,
    spender,
    balance,
    permit2TokenAllowance,
    permit2Amount,
    permit2Expiration,
    remainingLifetime,
    pullableNow,
    tokenDisabled: auth.tokenDisabled,
    chainTimestamp,
    emergencyExit: { to: executionAccount, data },
  }
}

/** Null when the server runs no Level 2 accounts (`LEVEL2_DISABLED`): there is nothing to show. */
export async function fetchSyncNodeExecutionAccount(controller: Address): Promise<SyncNodeExecutionAccount | null> {
  let body: unknown
  try {
    body = (await api.get(`${BASE}/execution-account`, { params: { controller } })).data
  } catch (error) {
    const refusal = toApiError(error, 'Could not read the execution account')
    if (refusal.status === 404 && refusal.code === 'LEVEL2_DISABLED') {
      return null
    }
    throw refusal
  }
  const parsed = parseSyncNodeExecutionAccount(body, controller)
  if (!parsed) {
    throw new SyncNodeApiError('The execution account state from the server is malformed', 502)
  }
  return parsed
}

/** Something the exit still removes: a live Permit2 allowance, the account's approval of Permit2, or tokens. */
export function syncNodeExecutionAccountHasExposure(account: SyncNodeExecutionAccount): boolean {
  return (
    account.deployed && (account.permit2Amount > 0n || account.permit2TokenAllowance > 0n || account.balance > 0n)
  )
}

export async function fetchSyncNodePermit2Status(planId: string): Promise<SyncNodePermit2ActivationStatus> {
  let body: unknown
  try {
    body = (await api.get(`${BASE}/status/${planId}`)).data
  } catch (error) {
    throw toApiError(error, 'Could not read the activation status')
  }
  return parseSyncNodePermit2Activation(body)
}
