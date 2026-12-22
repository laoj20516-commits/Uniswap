import { getAddress, isAddressEqual, parseAbi, type Address, type PublicClient } from 'viem'
import type { Direct4337Record } from './direct4337.js'
import type { Direct4337Settings } from './direct4337Config.js'
import { assertDirect4337Ready, createDirect4337Plan, type Direct4337Plan, type Direct4337Reads } from './direct4337Plan.js'
import {
  verifyDirect4337RegistryEntry,
  type Direct4337Registry,
  type Direct4337RegistryReads,
} from './direct4337Registry.js'
import { isDirect4337Terminal } from './direct4337Store.js'

export interface Direct4337IssuanceReads {
  /** `allowance(owner, permit2)` on the token and Permit2 `allowance(owner, token, spender)`. */
  issuanceAllowances(args: {
    token: Address
    permit2: Address
    owner: Address
    spender: Address
  }): Promise<{ erc20: bigint; permit2Nonce: bigint }>
}

export interface Direct4337IssuerDeps {
  settings: Direct4337Settings
  registry: Pick<Direct4337Registry, 'find'>
  plans: { latestForAccount(chainId: number, account: Address): Promise<Direct4337Record | null> }
  /** `Direct4337Sponsor.expire`: releases only with a finalized proof, otherwise returns the record unchanged. */
  expire(planId: string): Promise<Direct4337Record>
  reads: Direct4337Reads & Direct4337RegistryReads & Direct4337IssuanceReads
  newPlanId(): string
}

/**
 * Builds the authoritative plan for `controller` from the registry and fresh chain reads. Never
 * deploys anything and never accepts client-supplied policy, spender, pins or fee limits.
 * An open plan for the same account is returned as is; a new one is issued only once the previous
 * one is terminal (or safely expired).
 */
export function createDirect4337Issuer(deps: Direct4337IssuerDeps) {
  const { settings } = deps
  return async function issue(controllerInput: string, chainId: number): Promise<Direct4337Plan> {
    if (chainId !== settings.chainId) throw new Error('CHAIN_MISMATCH')
    const controller = getAddress(controllerInput)
    const entry = await deps.registry.find(chainId, controller)
    if (entry === null) throw new Error('CONTROLLER_NOT_REGISTERED')
    if (entry.generationId !== settings.generation.id) throw new Error('GENERATION_RETIRED')

    const verified = await verifyDirect4337RegistryEntry(entry, settings, deps.reads)
    if (!verified.ok) {
      console.error(
        JSON.stringify({ event: 'level3-direct4337-registry-unverified', codes: verified.errors }),
      )
      throw new Error('REGISTRY_ENTRY_UNVERIFIED')
    }

    const now = await deps.reads.timestamp()
    const latest = await deps.plans.latestForAccount(chainId, entry.executionAccount)
    if (latest !== null && !isDirect4337Terminal(latest.state)) {
      if (now < latest.plan.expiresAt) return latest.plan
      const expired = await deps.expire(latest.plan.planId)
      if (expired.state !== 'EXPIRED') throw new Error('PLAN_RECOVERY_PENDING')
    }
    if (latest !== null && latest.state === 'CONFIRMED' && latest.plan.policyHash === entry.policyHash)
      throw new Error('POLICY_ALREADY_ACTIVE')

    const token = settings.tokens.find((t) => isAddressEqual(t.address, entry.policy.token))
    if (token === undefined) throw new Error('TOKEN_NOT_ALLOWLISTED')
    const [nonce, allowances] = await Promise.all([
      deps.reads.nonce(entry.executionAccount),
      deps.reads.issuanceAllowances({
        token: entry.policy.token,
        permit2: entry.policy.permit2,
        owner: entry.executionAccount,
        spender: entry.spender,
      }),
    ])
    const expiresAt = now + settings.issuance.planTtlSeconds
    const permit2Expiration = BigInt(entry.policy.expiration)
    if (permit2Expiration <= expiresAt + settings.issuance.minActiveWindowSeconds)
      throw new Error('POLICY_EXPIRY_TOO_CLOSE')

    const g = settings.generation
    const plan = createDirect4337Plan({
      planId: deps.newPlanId(),
      policyId: `level3-direct:${chainId}:${entry.executionAccount.toLowerCase()}:v${entry.policyVersion}`,
      chainId,
      controller,
      executionAccount: entry.executionAccount,
      binding: settings.binding,
      entryPointCodeHash: g.entryPointCodeHash,
      implementationCodeHash: g.implementationCodeHash,
      paymasterCodeHash: g.paymasterCodeHash,
      permit2CodeHash: g.permit2CodeHash,
      spenderCodeHash: verified.spenderCodeHash,
      tokenCodeHash: token.runtimeCodeHash,
      currentErc20Allowance: allowances.erc20,
      minActiveWindow: settings.issuance.minActiveWindowSeconds,
      spender: entry.spender,
      policy: entry.policy,
      approvedAmount: entry.policy.lifetimeBudget,
      permit2Expiration,
      nonce,
      permit2Nonce: allowances.permit2Nonce,
      createdAt: now,
      expiresAt,
    })
    await assertDirect4337Ready(plan, deps.reads)
    return plan
  }
}

const erc20AllowanceAbi = parseAbi(['function allowance(address owner,address spender) view returns (uint256)'])
const permit2AllowanceAbi = parseAbi([
  'function allowance(address owner,address token,address spender) view returns (uint160 amount,uint48 expiration,uint48 nonce)',
])

export function createDirect4337IssuanceReads(client: PublicClient): Direct4337IssuanceReads {
  return {
    async issuanceAllowances({ token, permit2, owner, spender }) {
      const [erc20, [, , permit2Nonce]] = await Promise.all([
        client.readContract({ address: token, abi: erc20AllowanceAbi, functionName: 'allowance', args: [owner, permit2] }),
        client.readContract({
          address: permit2,
          abi: permit2AllowanceAbi,
          functionName: 'allowance',
          args: [owner, token, spender],
        }),
      ])
      return { erc20, permit2Nonce: BigInt(permit2Nonce) }
    },
  }
}
