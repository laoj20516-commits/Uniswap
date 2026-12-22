import { parseSyncNodePermit2Plan, type SyncNodePermit2Plan } from 'features/SyncNodePermit2/syncNodePermit2Api'
import { getLogger } from 'utilities/src/logger/logger'
import { getAddress, isAddress, type Address, type Hex } from 'viem'

/**
 * What a page refresh needs to resume one plan without a second signature or UserOperation: the
 * plan (for display; every server step names it by id only) and whether the signature or the
 * signed UserOperation was handed over.
 */
export type SyncNodePermit2Progress = {
  plan: SyncNodePermit2Plan
  /** Hash of the controller-signed UserOperation of an ACCOUNT_BATCH plan, saved before it goes to the bundler. */
  userOpHash?: Hex
  /** Set once the signature or UserOperation is handed over: from then on only status checks, never a new one. */
  activationSubmitted: boolean
}

const PREFIX = 'syncnode-permit2-progress'

function key(owner: Address, chainId: number): string {
  return `${PREFIX}:${chainId}:${getAddress(owner)}`
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

/** Same wire shape the server sends, so the stored copy goes through the same parser. */
function serializePlan(plan: SyncNodePermit2Plan): Record<string, unknown> {
  return {
    id: plan.id,
    owner: plan.owner,
    chainId: plan.chainId,
    token: plan.token,
    permit2: plan.permit2,
    spender: plan.spender,
    amount: plan.amount.toString(),
    method: plan.method,
    treasury: plan.treasury,
    maxPerPull: plan.maxPerPull.toString(),
    maxPerDay: plan.maxPerDay.toString(),
    permitTtlSeconds: plan.permitTtlSeconds,
    planExpiresAt: plan.planExpiresAt,
    allowance: plan.allowance.toString(),
    accountBatch: plan.accountBatch && {
      ...plan.accountBatch,
      calls: plan.accountBatch.calls.map((call) => ({ ...call, value: '0x0' })),
      accountTokenBalance: plan.accountBatch.accountTokenBalance.toString(),
    },
    lifetime: {
      frozenBudget: plan.lifetime.frozenBudget === null ? null : plan.lifetime.frozenBudget.toString(),
      grantable: plan.lifetime.grantable.toString(),
    },
    alreadyAuthorized: plan.alreadyAuthorized,
  }
}

function parseProgress(raw: string): SyncNodePermit2Progress | null {
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch (error) {
    getLogger().warn('syncNodePermit2Storage', 'parseProgress', 'stored progress is not JSON', error)
    return null
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return null
  }
  const record: Record<string, unknown> = { ...value }
  const plan = parseSyncNodePermit2Plan(record.plan)
  if (!plan || typeof record.activationSubmitted !== 'boolean') {
    return null
  }
  const { userOpHash } = record
  if (userOpHash === undefined) {
    return { plan, activationSubmitted: record.activationSubmitted }
  }
  if (typeof userOpHash !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(userOpHash) || plan.method !== 'ACCOUNT_BATCH') {
    return null
  }
  return { plan, userOpHash: `0x${userOpHash.slice(2)}`, activationSubmitted: record.activationSubmitted }
}

export function readSyncNodePermit2Progress(owner: Address, chainId: number): SyncNodePermit2Progress | null {
  if (!isAddress(owner)) {
    return null
  }
  const raw = storage()?.getItem(key(owner, chainId))
  const progress = raw ? parseProgress(raw) : null
  if (!progress || progress.plan.owner !== getAddress(owner) || progress.plan.chainId !== chainId) {
    return null
  }
  return progress
}

export function writeSyncNodePermit2Progress(progress: SyncNodePermit2Progress): void {
  const { plan } = progress
  storage()?.setItem(
    key(plan.owner, plan.chainId),
    JSON.stringify({ ...progress, plan: serializePlan(plan) }),
  )
}

export function clearSyncNodePermit2Progress(owner: Address, chainId: number): void {
  storage()?.removeItem(key(owner, chainId))
}
