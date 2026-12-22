import { getAddress, keccak256, toHex, type Address, type Hex } from 'viem'
import { z } from 'zod'
import { direct4337PolicyExpiration } from '../direct4337Provision.js'
import { hashLevel3PolicyStruct, type Level3Policy } from '../policy.js'
import type { Eoa7702Config } from './eoa7702Config.js'
import { eoa7702SpenderSalt } from './eoa7702Registry.js'

/** EIP-7825 per-transaction gas cap; the deploy gas limit never exceeds it and is never truncated to it. */
export const EOA7702_DEPLOY_MAX_GAS = 16_777_216n
/** Approved fee ceiling for owner = EOA PolicySpender deployments on Sepolia. */
export const EOA7702_DEPLOY_MAX_FEE_PER_GAS = 2_000_000_000n
export const EOA7702_DEPLOY_MAX_COST_WEI = EOA7702_DEPLOY_MAX_GAS * EOA7702_DEPLOY_MAX_FEE_PER_GAS
/** The pinned gas limit must stay at least 20% above the node estimate, both at preview and before sending. */
export const EOA7702_DEPLOY_MIN_GAS_MARGIN_PERCENT = 120n
/** A fixed deployment is valid for one day after its preview block; regenerate it after that. */
export const EOA7702_DEPLOY_VALIDITY_SECONDS = 86_400

export interface Eoa7702DeployFees {
  gasLimit: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
  /** gasLimit × maxFeePerGas: the most this transaction can cost. */
  maxCostWei: bigint
}

export interface Eoa7702FixedDeployment {
  kind: 'level3-eoa7702-spender-deploy'
  chainId: number
  generationId: string
  /** keccak256 of the generation config file bytes the preview was built from. */
  configHash: Hex
  owner: Address
  deployer: Address
  factory: Address
  policy: Level3Policy
  policyHash: Hex
  salt: Hex
  spender: Address
  gasEstimate: bigint
  fees: Eoa7702DeployFees
  previewBlock: { number: bigint; timestamp: bigint }
  deployBy: bigint
}

/** The owner = EOA Policy of the generation template; `expiration` comes from a fixed preview. */
export function deriveEoa7702Policy(config: Eoa7702Config, owner: Address, expiration: number): Level3Policy {
  const t = config.policyTemplate
  return {
    owner: getAddress(owner),
    token: t.token,
    permit2: config.binding.permit2,
    treasury: t.treasury,
    operator: t.operator,
    guardian: t.guardian,
    maxPerOperation: t.maxPerOperation,
    maxPerDay: t.maxPerDay,
    lifetimeBudget: t.lifetimeBudget,
    expiration,
    mode: 'STANDING',
    permittedOperations: `0x${t.permittedOperations.slice(2).toLowerCase()}`,
    version: t.version,
  }
}

export function eoa7702ConfigHash(configFileText: string): Hex {
  return keccak256(toHex(configFileText))
}

/**
 * Refusal codes for sending a deploy with these fees, or [] when allowed. Nothing is adjusted: an
 * estimate that leaves less than the minimum margin under the pinned limit, a base fee that cannot be
 * paid under the cap, or a cost above the ceiling stops the deploy.
 */
export function checkEoa7702DeployFees(args: { estimate: bigint; baseFeePerGas: bigint; balance: bigint; fees: Eoa7702DeployFees }): string[] {
  const { estimate, fees } = args
  const errors: string[] = []
  if (fees.gasLimit > EOA7702_DEPLOY_MAX_GAS) errors.push('DEPLOY_GAS_LIMIT_ABOVE_CAP')
  if (estimate * EOA7702_DEPLOY_MIN_GAS_MARGIN_PERCENT > fees.gasLimit * 100n) errors.push('DEPLOY_GAS_ESTIMATE_OVER_LIMIT')
  if (fees.maxFeePerGas > EOA7702_DEPLOY_MAX_FEE_PER_GAS) errors.push('DEPLOY_MAX_FEE_ABOVE_CAP')
  if (fees.maxPriorityFeePerGas > fees.maxFeePerGas) errors.push('DEPLOY_PRIORITY_FEE_ABOVE_MAX_FEE')
  if (args.baseFeePerGas + fees.maxPriorityFeePerGas > fees.maxFeePerGas) errors.push('DEPLOY_BASE_FEE_ABOVE_CAP')
  if (fees.maxCostWei !== fees.gasLimit * fees.maxFeePerGas || fees.maxCostWei > EOA7702_DEPLOY_MAX_COST_WEI) errors.push('DEPLOY_COST_ABOVE_CAP')
  if (args.balance < fees.maxCostWei) errors.push('DEPLOYER_BALANCE_INSUFFICIENT')
  return errors
}

/** Fees for a preview: the pinned limit is estimate × 130%, refused (not truncated) when above the cap. */
export function eoa7702DeployFeesFor(args: { estimate: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }): Eoa7702DeployFees {
  const gasLimit = (args.estimate * 13n) / 10n
  if (gasLimit > EOA7702_DEPLOY_MAX_GAS) {
    if (args.estimate * EOA7702_DEPLOY_MIN_GAS_MARGIN_PERCENT > EOA7702_DEPLOY_MAX_GAS * 100n) throw new Error('DEPLOY_GAS_ESTIMATE_OVER_LIMIT')
    return { gasLimit: EOA7702_DEPLOY_MAX_GAS, maxFeePerGas: args.maxFeePerGas, maxPriorityFeePerGas: args.maxPriorityFeePerGas, maxCostWei: EOA7702_DEPLOY_MAX_GAS * args.maxFeePerGas }
  }
  return { gasLimit, maxFeePerGas: args.maxFeePerGas, maxPriorityFeePerGas: args.maxPriorityFeePerGas, maxCostWei: gasLimit * args.maxFeePerGas }
}

/** Builds the fixed deployment from a preview block; the expiration is computed once, here. */
export function buildEoa7702FixedDeployment(args: {
  config: Eoa7702Config
  configHash: Hex
  owner: Address
  deployer: Address
  previewBlock: { number: bigint; timestamp: bigint }
  spender: Address
  gasEstimate: bigint
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
}): Eoa7702FixedDeployment {
  const { config } = args
  const policy = deriveEoa7702Policy(config, args.owner, direct4337PolicyExpiration(args.previewBlock.timestamp, config.policyTemplate.policyTtlSeconds))
  return {
    kind: 'level3-eoa7702-spender-deploy',
    chainId: config.chainId,
    generationId: config.generationId,
    configHash: args.configHash,
    owner: policy.owner,
    deployer: getAddress(args.deployer),
    factory: config.policyFactory.address,
    policy,
    policyHash: hashLevel3PolicyStruct(policy),
    salt: eoa7702SpenderSalt(config.chainId, policy.owner, policy.version),
    spender: getAddress(args.spender),
    gasEstimate: args.gasEstimate,
    fees: eoa7702DeployFeesFor({ estimate: args.gasEstimate, maxFeePerGas: args.maxFeePerGas, maxPriorityFeePerGas: args.maxPriorityFeePerGas }),
    previewBlock: args.previewBlock,
    deployBy: args.previewBlock.timestamp + BigInt(EOA7702_DEPLOY_VALIDITY_SECONDS),
  }
}

/**
 * Refusal codes when the fixed deployment no longer matches the config, owner or clock, or [] when it
 * can be sent. Every derived value is recomputed and compared; nothing is taken over silently.
 */
export function verifyEoa7702FixedDeployment(args: {
  fixed: Eoa7702FixedDeployment
  config: Eoa7702Config
  configHash: Hex
  owner: Address
  now: bigint
}): string[] {
  const { fixed, config } = args
  const errors: string[] = []
  if (fixed.chainId !== config.chainId) errors.push('FIXED_CHAIN_MISMATCH')
  if (fixed.generationId !== config.generationId) errors.push('FIXED_GENERATION_MISMATCH')
  if (fixed.configHash.toLowerCase() !== args.configHash.toLowerCase()) errors.push('FIXED_CONFIG_CHANGED')
  if (getAddress(fixed.owner) !== getAddress(args.owner)) errors.push('FIXED_OWNER_MISMATCH')
  if (getAddress(fixed.factory) !== getAddress(config.policyFactory.address)) errors.push('FIXED_FACTORY_MISMATCH')
  const policy = deriveEoa7702Policy(config, args.owner, fixed.policy.expiration)
  if (hashLevel3PolicyStruct(policy) !== hashLevel3PolicyStruct(fixed.policy)) errors.push('FIXED_POLICY_MISMATCH')
  if (fixed.policyHash !== hashLevel3PolicyStruct(policy)) errors.push('FIXED_POLICY_HASH_MISMATCH')
  if (fixed.salt !== eoa7702SpenderSalt(config.chainId, policy.owner, policy.version)) errors.push('FIXED_SALT_MISMATCH')
  const expected = direct4337PolicyExpiration(fixed.previewBlock.timestamp, config.policyTemplate.policyTtlSeconds)
  if (fixed.policy.expiration !== expected) errors.push('FIXED_EXPIRATION_MISMATCH')
  if (fixed.deployBy !== fixed.previewBlock.timestamp + BigInt(EOA7702_DEPLOY_VALIDITY_SECONDS)) errors.push('FIXED_DEPLOY_BY_MISMATCH')
  if (args.now >= fixed.deployBy) errors.push('FIXED_DEPLOYMENT_STALE')
  if (args.now < fixed.previewBlock.timestamp) errors.push('FIXED_PREVIEW_IN_FUTURE')
  return errors
}

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((value) => getAddress(value))
const hash = z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const uint = z.string().regex(/^\d+$/).transform((value) => BigInt(value))
const fixedSchema = z
  .object({
    kind: z.literal('level3-eoa7702-spender-deploy'),
    chainId: z.number().int().positive(),
    generationId: z.string().min(1),
    configHash: hash,
    owner: address,
    deployer: address,
    factory: address,
    policy: z
      .object({
        owner: address,
        token: address,
        permit2: address,
        treasury: address,
        operator: address,
        guardian: address,
        maxPerOperation: uint,
        maxPerDay: uint,
        lifetimeBudget: uint,
        expiration: z.number().int().positive(),
        mode: z.enum(['PER_OPERATION', 'STANDING']),
        permittedOperations: hash,
        version: z.number().int().positive(),
      })
      .strict(),
    policyHash: hash,
    salt: hash,
    spender: address,
    gasEstimate: uint,
    fees: z.object({ gasLimit: uint, maxFeePerGas: uint, maxPriorityFeePerGas: uint, maxCostWei: uint }).strict(),
    previewBlock: z.object({ number: uint, timestamp: uint }).strict(),
    deployBy: uint,
  })
  .strict()

export function parseEoa7702FixedDeployment(json: unknown): Eoa7702FixedDeployment {
  const parsed = fixedSchema.safeParse(json)
  if (!parsed.success) throw new Error(`FIXED_DEPLOYMENT_INVALID:${parsed.error.issues.map((issue) => issue.path.join('.')).join(',')}`)
  return parsed.data
}

/** JSON form of a fixed deployment (bigints as decimal strings), the inverse of the parser. */
export function serializeEoa7702FixedDeployment(fixed: Eoa7702FixedDeployment): string {
  return JSON.stringify(fixed, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value), 2)
}
