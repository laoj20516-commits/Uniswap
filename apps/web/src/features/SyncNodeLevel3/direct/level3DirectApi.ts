import { isAxiosError } from 'axios'
import api from 'utils/api'
import { getAddress, isAddress, type Address, type Hex } from 'viem'

const BASE = '/api/syncnode/level3/direct'

type Json = Record<string, unknown>

export type Level3DirectState =
  | 'ISSUED'
  | 'RESERVED'
  | 'SPONSORED'
  | 'REJECTED'
  | 'SIGNED'
  | 'SUBMITTING'
  | 'UNKNOWN'
  | 'PENDING_VERIFICATION'
  | 'CONFIRMED'
  | 'REVERTED'
  | 'EXPIRED'

const STATES: readonly Level3DirectState[] = [
  'ISSUED',
  'RESERVED',
  'SPONSORED',
  'REJECTED',
  'SIGNED',
  'SUBMITTING',
  'UNKNOWN',
  'PENDING_VERIFICATION',
  'CONFIRMED',
  'REVERTED',
  'EXPIRED',
]

export type Level3DirectCall = { to: Address; value: bigint; data: Hex }

export type Level3DirectPolicy = {
  owner: Address
  token: Address
  permit2: Address
  treasury: Address
  operator: Address
  guardian: Address
  maxPerOperation: bigint
  maxPerDay: bigint
  lifetimeBudget: bigint
  expiration: number
  mode: 'STANDING' | 'PER_OPERATION'
  permittedOperations: Hex
  version: number
}

/** The server's canonical plan, as far as this page displays and re-checks it. */
export type Level3DirectPlan = {
  planId: string
  planHash: Hex
  chainId: number
  controller: Address
  executionAccount: Address
  entryPoint: Address
  paymaster: Address
  spender: Address
  policy: Level3DirectPolicy
  policyHash: Hex
  approvedAmount: bigint
  permit2Expiration: bigint
  currentErc20Allowance: bigint
  nonce: bigint
  expiresAt: number
  calls: Level3DirectCall[]
  callData: Hex
}

export type Level3DirectOperation = {
  /** Level 3 accounts are deployed by the ops script before issuance; an operation that deploys is refused. */
  deploysAccount: boolean
  sender: Address
  nonce: bigint
  callData: Hex
  callGasLimit: bigint
  verificationGasLimit: bigint
  preVerificationGas: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
  paymasterVerificationGasLimit: bigint
  paymasterPostOpGasLimit: bigint
}

export type Level3DirectRecord = {
  state: Level3DirectState
  plan: Level3DirectPlan
  operation?: Level3DirectOperation
  paymasterData?: Hex
  userOpHash?: Hex
  validUntil?: number
  txHash?: Hex
}

export class Level3DirectApiError extends Error {
  constructor(message: string, readonly status: number, readonly requestId?: string) {
    super(message)
    this.name = 'Level3DirectApiError'
  }
}

function isRecord(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function readAddress(value: unknown): Address | null {
  return typeof value === 'string' && isAddress(value) ? getAddress(value) : null
}
function readUint(value: unknown): bigint | null {
  return typeof value === 'string' && /^\d{1,78}$/.test(value) ? BigInt(value) : null
}
function readSafeInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0) {
    return value
  }
  const big = readUint(value)
  return big !== null && big <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(big) : null
}
function readHex(value: unknown, bytes?: number): Hex | null {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]*$/.test(value) || value.length % 2 !== 0) {
    return null
  }
  if (bytes !== undefined && value.length !== 2 + bytes * 2) {
    return null
  }
  return `0x${value.slice(2)}`
}

function parsePolicy(value: unknown): Level3DirectPolicy | null {
  if (!isRecord(value)) {
    return null
  }
  const owner = readAddress(value.owner)
  const token = readAddress(value.token)
  const permit2 = readAddress(value.permit2)
  const treasury = readAddress(value.treasury)
  const operator = readAddress(value.operator)
  const guardian = readAddress(value.guardian)
  const maxPerOperation = readUint(value.maxPerOperation)
  const maxPerDay = readUint(value.maxPerDay)
  const lifetimeBudget = readUint(value.lifetimeBudget)
  const expiration = readSafeInt(value.expiration)
  const permittedOperations = readHex(value.permittedOperations, 32)
  const version = readSafeInt(value.version)
  const mode = value.mode === 'STANDING' || value.mode === 'PER_OPERATION' ? value.mode : null
  if (
    !owner ||
    !token ||
    !permit2 ||
    !treasury ||
    !operator ||
    !guardian ||
    maxPerOperation === null ||
    maxPerDay === null ||
    lifetimeBudget === null ||
    expiration === null ||
    !permittedOperations ||
    version === null ||
    !mode
  ) {
    return null
  }
  return {
    owner,
    token,
    permit2,
    treasury,
    operator,
    guardian,
    maxPerOperation,
    maxPerDay,
    lifetimeBudget,
    expiration,
    mode,
    permittedOperations,
    version,
  }
}

function parseCall(value: unknown): Level3DirectCall | null {
  if (!isRecord(value)) {
    return null
  }
  const to = readAddress(value.to)
  const callValue = readUint(value.value)
  const data = readHex(value.data)
  return to && callValue !== null && data ? { to, value: callValue, data } : null
}

function parseLevel3DirectPlan(value: unknown): Level3DirectPlan | null {
  if (!isRecord(value) || !isRecord(value.binding) || !Array.isArray(value.calls)) {
    return null
  }
  const policy = parsePolicy(value.policy)
  const calls: Level3DirectCall[] = []
  for (const entry of value.calls) {
    const call = parseCall(entry)
    if (!call) {
      return null
    }
    calls.push(call)
  }
  const planId = typeof value.planId === 'string' && value.planId.length > 0 ? value.planId : null
  const planHash = readHex(value.planHash, 32)
  const chainId = readSafeInt(value.chainId)
  const controller = readAddress(value.controller)
  const executionAccount = readAddress(value.executionAccount)
  const entryPoint = readAddress(value.binding.entryPoint)
  const paymaster = readAddress(value.binding.paymaster)
  const spender = readAddress(value.spender)
  const policyHash = readHex(value.policyHash, 32)
  const approvedAmount = readUint(value.approvedAmount)
  const permit2Expiration = readUint(value.permit2Expiration)
  const currentErc20Allowance = readUint(value.currentErc20Allowance)
  const nonce = readUint(value.nonce)
  const expiresAt = readSafeInt(value.expiresAt)
  const callData = readHex(value.callData)
  if (
    !policy ||
    planId === null ||
    planHash === null ||
    chainId === null ||
    controller === null ||
    executionAccount === null ||
    entryPoint === null ||
    paymaster === null ||
    spender === null ||
    policyHash === null ||
    approvedAmount === null ||
    permit2Expiration === null ||
    currentErc20Allowance === null ||
    nonce === null ||
    expiresAt === null ||
    callData === null
  ) {
    return null
  }
  return {
    planId,
    planHash,
    chainId,
    controller,
    executionAccount,
    entryPoint,
    paymaster,
    spender,
    policy,
    policyHash,
    approvedAmount,
    permit2Expiration,
    currentErc20Allowance,
    nonce,
    expiresAt,
    calls,
    callData,
  }
}

function parseOperation(value: unknown): Level3DirectOperation | null {
  if (!isRecord(value)) {
    return null
  }
  const sender = readAddress(value.sender)
  const callData = readHex(value.callData)
  const nonce = readUint(value.nonce)
  const callGasLimit = readUint(value.callGasLimit)
  const verificationGasLimit = readUint(value.verificationGasLimit)
  const preVerificationGas = readUint(value.preVerificationGas)
  const maxFeePerGas = readUint(value.maxFeePerGas)
  const maxPriorityFeePerGas = readUint(value.maxPriorityFeePerGas)
  const paymasterVerificationGasLimit = readUint(value.paymasterVerificationGasLimit)
  const paymasterPostOpGasLimit = readUint(value.paymasterPostOpGasLimit)
  if (
    !sender ||
    !callData ||
    nonce === null ||
    callGasLimit === null ||
    verificationGasLimit === null ||
    preVerificationGas === null ||
    maxFeePerGas === null ||
    maxPriorityFeePerGas === null ||
    paymasterVerificationGasLimit === null ||
    paymasterPostOpGasLimit === null
  ) {
    return null
  }
  return {
    deploysAccount: value.deployment !== undefined,
    sender,
    nonce,
    callData,
    callGasLimit,
    verificationGasLimit,
    preVerificationGas,
    maxFeePerGas,
    maxPriorityFeePerGas,
    paymasterVerificationGasLimit,
    paymasterPostOpGasLimit,
  }
}

/** A SyncNode record as relayed by the backend; any field that does not parse makes the whole answer malformed. */
export function parseLevel3DirectRecord(value: unknown): Level3DirectRecord | null {
  if (!isRecord(value)) {
    return null
  }
  const state = STATES.find((s) => s === value.state)
  const plan = parseLevel3DirectPlan(value.plan)
  if (!state || !plan) {
    return null
  }
  const record: Level3DirectRecord = { state, plan }
  if (value.operation !== undefined) {
    const operation = parseOperation(value.operation)
    if (!operation) {
      return null
    }
    record.operation = operation
  }
  for (const [key, bytes] of [
    ['paymasterData', undefined],
    ['userOpHash', 32],
    ['txHash', 32],
  ] as const) {
    if (value[key] !== undefined) {
      const hex = readHex(value[key], bytes)
      if (!hex) {
        return null
      }
      record[key] = hex
    }
  }
  if (value.validUntil !== undefined) {
    const validUntil = readSafeInt(value.validUntil)
    if (validUntil === null) {
      return null
    }
    record.validUntil = validUntil
  }
  return record
}

function toApiError(error: unknown, fallback: string): Level3DirectApiError {
  if (isAxiosError(error) && error.response) {
    const data: unknown = error.response.data
    const requestId =
      isRecord(data) && typeof data.requestId === 'string' ? data.requestId : undefined
    const message = isRecord(data) && typeof data.message === 'string' ? data.message : fallback
    return new Level3DirectApiError(message, error.response.status, requestId)
  }
  return new Level3DirectApiError(error instanceof Error ? error.message : fallback, 0)
}

async function post(
  path: string,
  body: Json,
  fallback: string,
): Promise<{ status: number; data: unknown }> {
  try {
    const response = await api.post(`${BASE}/${path}`, body)
    return { status: response.status, data: response.data }
  } catch (error) {
    throw toApiError(error, fallback)
  }
}

function recordOf(
  data: unknown,
  expect: { controller: Address; chainId: number },
): Level3DirectRecord {
  const record = parseLevel3DirectRecord(data)
  if (!record) {
    throw new Level3DirectApiError('The Level 3 plan from the server is malformed', 502)
  }
  if (
    record.plan.controller !== getAddress(expect.controller) ||
    record.plan.chainId !== expect.chainId
  ) {
    throw new Level3DirectApiError('The Level 3 plan is for another wallet or chain', 502)
  }
  return record
}

export type Level3DirectBinding = {
  controller: Address
  chainId: number
  planId: string
  planHash: Hex
}

export async function fetchLevel3DirectConfig(): Promise<{ enabled: boolean; chainId?: number }> {
  try {
    const data: unknown = (await api.get(`${BASE}/config`)).data
    if (isRecord(data) && data.enabled === true && typeof data.chainId === 'number') {
      return { enabled: true, chainId: data.chainId }
    }
    return { enabled: false }
  } catch {
    return { enabled: false }
  }
}

export async function planLevel3Direct(input: {
  controller: Address
  chainId: number
}): Promise<Level3DirectRecord> {
  const { data } = await post(
    'plan',
    { controller: input.controller, chainId: input.chainId },
    'Could not issue the Level 3 plan',
  )
  return recordOf(data, input)
}

export async function prepareLevel3Direct(input: Level3DirectBinding): Promise<Level3DirectRecord> {
  const { data } = await post('prepare', input, 'Could not prepare the sponsored operation')
  return recordOf(data, input)
}

/**
 * Submits the signature once. A 202 timeout from the proxy is UNKNOWN, never a failure: the operation
 * may be in the bundler, so the caller polls the status and never asks for a new signature.
 */
export async function submitLevel3Direct(
  input: Level3DirectBinding & { signature: Hex },
): Promise<{ kind: 'record'; record: Level3DirectRecord } | { kind: 'unknown' }> {
  const { status, data } = await post('submit', input, 'The signed operation was refused')
  if (status === 202) {
    return { kind: 'unknown' }
  }
  return { kind: 'record', record: recordOf(data, input) }
}

export async function statusLevel3Direct(input: Level3DirectBinding): Promise<Level3DirectRecord> {
  const { data } = await post('status', input, 'Could not read the Level 3 status')
  return recordOf(data, input)
}
