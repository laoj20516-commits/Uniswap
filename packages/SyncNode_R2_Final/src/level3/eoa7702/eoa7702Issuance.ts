import { createHmac } from 'node:crypto'
import { erc20Abi, getAddress, keccak256, parseAbi, toHex, type Address, type Hex, type PublicClient } from 'viem'
import { entryPoint07Abi } from 'viem/account-abstraction'
import { createEoa7702Plan, type Eoa7702Plan } from './eoa7702Plan.js'
import type { Eoa7702Settings } from './eoa7702Config.js'
import { verifyEoa7702RegistryEntry, type Eoa7702RegistryReads, type PostgresEoa7702Registry } from './eoa7702Registry.js'
import { isEoa7702Terminal, type Eoa7702ExpiryProof, type Eoa7702Record, type PostgresEoa7702Store } from './eoa7702Store.js'

export interface Eoa7702IssuanceReads extends Eoa7702RegistryReads {
  timestamp(): Promise<bigint>
  /** `token.allowance(owner, permit2)` and Permit2 `allowance(owner, token, spender).nonce`. */
  issuanceAllowances(args: { token: Address; permit2: Address; owner: Address; spender: Address }): Promise<{ erc20: bigint; permit2Nonce: bigint }>
  /** Finalized block and `EntryPoint.getNonce(owner, key)` at it. */
  expiryProof(args: { owner: Address; entryPoint: Address; nonceKey: bigint; chainId: number }): Promise<Eoa7702ExpiryProof>
}

export interface Eoa7702IssuerDeps {
  settings: Pick<Eoa7702Settings, 'config' | 'allowedSenders'>
  registry: Pick<PostgresEoa7702Registry, 'find'>
  store: Pick<PostgresEoa7702Store, 'issue' | 'latestForOwner' | 'expire'>
  reads: Eoa7702IssuanceReads
  /** Server-only HMAC key (≥ 32 bytes); plan tokens are derived from it and never stored. */
  planTokenSecret: Uint8Array
  newPlanId(): string
  /** Sanitized metadata only: never plan tokens, session ids, keys or URLs. */
  log(event: Record<string, unknown>): void
}

function hmac(secret: Uint8Array, label: string, ...parts: string[]): Buffer {
  return createHmac('sha256', secret).update([label, ...parts].join('\u0000')).digest()
}

/** The token one session uses for one plan: unpredictable without the key, the same on every re-request. */
export function eoa7702PlanToken(secret: Uint8Array, sessionId: string, planId: string): string {
  return hmac(secret, 'SyncNode.Level3.Eoa7702.planToken', sessionId, planId).toString('base64url')
}

/** Keyed identity of a session, stored with its plans; the raw session id is never stored. */
export function eoa7702SessionBinding(secret: Uint8Array, sessionId: string): Hex {
  return `0x${hmac(secret, 'SyncNode.Level3.Eoa7702.session', sessionId).toString('hex')}`
}

export function eoa7702PlanTokenHash(planToken: string): Hex {
  return keccak256(toHex(planToken))
}

export interface Eoa7702Issued {
  record: Eoa7702Record
  /** Returned to the creating session only; never logged or persisted. */
  planToken: string
  reused: boolean
}

/**
 * Builds the plan for an allow-listed owner from its registry entry and fresh chain reads. Never
 * deploys and never accepts client-supplied policy, spender or pins. The same session asking again
 * gets the same open plan and token (no second reservation can follow: reservations are per plan);
 * another session is refused while that plan is open.
 */
export function createEoa7702Issuer(deps: Eoa7702IssuerDeps) {
  if (deps.planTokenSecret.length < 32) throw new Error('PLAN_TOKEN_SECRET_TOO_SHORT')
  const { config } = deps.settings
  return async function issue(input: { owner: string; sessionId: string }): Promise<Eoa7702Issued> {
    if (input.sessionId.length < 16) throw new Error('SESSION_REQUIRED')
    const owner = getAddress(input.owner)
    if (!deps.settings.allowedSenders.has(owner.toLowerCase())) throw new Error('SENDER_NOT_ALLOWED')
    const binding = eoa7702SessionBinding(deps.planTokenSecret, input.sessionId)

    const entry = await deps.registry.find(config.chainId, owner)
    if (entry === null) throw new Error('OWNER_NOT_REGISTERED')
    if (entry.generationId !== config.generationId) throw new Error('GENERATION_RETIRED')
    if (entry.spenderCodeHash === undefined) throw new Error('SPENDER_CODE_HASH_UNPINNED')
    const verified = await verifyEoa7702RegistryEntry(entry, config, deps.reads)
    if (!verified.ok) {
      deps.log({ event: 'level3-eoa7702-registry-unverified', codes: verified.errors })
      throw new Error('REGISTRY_ENTRY_UNVERIFIED')
    }
    const state = await deps.reads.spenderState(entry.spender)
    if (state.activated) throw new Error('POLICY_ALREADY_ACTIVE')

    const now = await deps.reads.timestamp()
    const latest = await deps.store.latestForOwner(config.chainId, owner)
    if (latest !== null && !isEoa7702Terminal(latest.state)) {
      if (now < latest.plan.expiresAt) {
        if (latest.sessionBinding.toLowerCase() !== binding.toLowerCase()) throw new Error('PLAN_OPEN_IN_ANOTHER_SESSION')
        return { record: latest, planToken: eoa7702PlanToken(deps.planTokenSecret, input.sessionId, latest.plan.planId), reused: true }
      }
      const nonceKey = latest.operation === undefined ? 0n : latest.operation.nonce >> 64n
      const proof = await deps.reads.expiryProof({ owner, entryPoint: config.binding.entryPoint, nonceKey, chainId: config.chainId })
      const expired = await deps.store.expire(latest.plan.planId, proof)
      if (expired.state !== 'EXPIRED') throw new Error('PLAN_RECOVERY_PENDING')
    }
    if (latest !== null && latest.state === 'CONFIRMED' && latest.plan.policyHash === entry.policyHash) throw new Error('POLICY_ALREADY_ACTIVE')

    const allowances = await deps.reads.issuanceAllowances({ token: entry.policy.token, permit2: entry.policy.permit2, owner, spender: entry.spender })
    const expiresAt = now + BigInt(config.issuance.planTtlSeconds)
    const permit2Expiration = BigInt(entry.policy.expiration)
    if (permit2Expiration <= expiresAt + BigInt(config.issuance.minActiveWindowSeconds)) throw new Error('POLICY_EXPIRY_TOO_CLOSE')

    const planId = deps.newPlanId()
    const plan: Eoa7702Plan = createEoa7702Plan({
      planId,
      policyId: config.policyId,
      chainId: config.chainId,
      owner,
      binding: config.binding,
      entryPointCodeHash: config.codeHashes.entryPoint,
      paymasterCodeHash: config.codeHashes.paymaster,
      permit2CodeHash: config.codeHashes.permit2,
      spenderCodeHash: entry.spenderCodeHash,
      tokenCodeHash: verified.tokenCodeHash,
      currentErc20Allowance: allowances.erc20,
      minActiveWindow: BigInt(config.issuance.minActiveWindowSeconds),
      spender: entry.spender,
      policy: entry.policy,
      approvedAmount: entry.policy.lifetimeBudget,
      permit2Expiration,
      permit2Nonce: allowances.permit2Nonce,
      createdAt: now,
      expiresAt,
    })
    const planToken = eoa7702PlanToken(deps.planTokenSecret, input.sessionId, planId)
    const record = await deps.store.issue(plan, eoa7702PlanTokenHash(planToken), binding)
    deps.log({ event: 'level3-eoa7702-plan-issued', planId, owner, calls: plan.calls.length })
    return { record, planToken, reused: false }
  }
}

const permit2AllowanceAbi = parseAbi([
  'function allowance(address owner,address token,address spender) view returns (uint160 amount,uint48 expiration,uint48 nonce)',
])

/** Server-side only: the RPC URL may carry credentials. */
export function createEoa7702IssuanceReads(client: PublicClient, registryReads: Eoa7702RegistryReads): Eoa7702IssuanceReads {
  return {
    ...registryReads,
    timestamp: async () => (await client.getBlock({ blockTag: 'latest' })).timestamp,
    async issuanceAllowances({ token, permit2, owner, spender }) {
      const [erc20, [, , permit2Nonce]] = await Promise.all([
        client.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, permit2] }),
        client.readContract({ address: permit2, abi: permit2AllowanceAbi, functionName: 'allowance', args: [owner, token, spender] }),
      ])
      return { erc20, permit2Nonce: BigInt(permit2Nonce) }
    },
    async expiryProof({ owner, entryPoint, nonceKey, chainId }) {
      const block = await client.getBlock({ blockTag: 'finalized' })
      const nonce = await client.readContract({ address: entryPoint, abi: entryPoint07Abi, functionName: 'getNonce', args: [owner, nonceKey], blockNumber: block.number })
      return { chainId, account: owner, entryPoint, blockHash: block.hash, timestamp: block.timestamp, nonce }
    },
  }
}
