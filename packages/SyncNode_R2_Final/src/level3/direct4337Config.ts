import { getAddress, isAddressEqual, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'
import { controlledAccountCodeHash, type Level2Binding } from '../sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../sponsored/plan.js'
import { isAllowedToken } from '../tokenAllowlist.js'
import type { Direct4337SponsorConfig } from './direct4337.js'

const UINT160_LIMIT = 1n << 160n
const UINT48_LIMIT = 2 ** 48

const addressField = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value): Address => getAddress(value))
const codeHashField = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .refine((value) => !/^0x0{64}$/.test(value), 'zero code hash')
  .transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const bytes32Field = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const uintField = z
  .string()
  .regex(/^\d{1,78}$/)
  .transform((value) => BigInt(value))
const seconds = z.number().int().positive().max(UINT48_LIMIT)

const fileSchema = z
  .object({
    schemaVersion: z.literal(1),
    network: z.enum(['anvil-sepolia-fork', 'sepolia']),
    chainId: z.number().int().positive(),
    generation: z
      .object({
        id: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
        entryPoint: addressField,
        factory: addressField,
        implementation: addressField,
        paymaster: addressField,
        paymasterSigner: addressField,
        permit2: addressField,
        policyFactory: addressField,
        entryPointCodeHash: codeHashField,
        implementationCodeHash: codeHashField,
        paymasterCodeHash: codeHashField,
        permit2CodeHash: codeHashField,
        policyFactoryCodeHash: codeHashField,
      })
      .strict(),
    policyTemplate: z
      .object({
        version: z.number().int().positive().max(2 ** 31 - 1),
        token: addressField,
        treasury: addressField,
        operator: addressField,
        guardian: addressField,
        maxPerOperation: uintField,
        maxPerDay: uintField,
        lifetimeBudget: uintField,
        policyTtlSeconds: seconds,
        permittedOperations: bytes32Field,
      })
      .strict(),
    tokens: z
      .array(
        z
          .object({
            address: addressField,
            runtimeCodeHash: codeHashField,
            category: z.enum(['STANDARD', 'NO_RETURN', 'RESET_FIRST']),
            proxyImplementation: addressField.optional(),
            reviewedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          })
          .strict(),
      )
      .min(1)
      .max(64),
    issuance: z
      .object({
        planTtlSeconds: seconds,
        minActiveWindowSeconds: seconds,
        confirmations: z.number().int().positive().max(1_000),
      })
      .strict(),
  })
  .strict()

export interface Direct4337Generation {
  id: string
  entryPoint: Address
  factory: Address
  implementation: Address
  paymaster: Address
  paymasterSigner: Address
  permit2: Address
  policyFactory: Address
  entryPointCodeHash: Hex
  implementationCodeHash: Hex
  paymasterCodeHash: Hex
  permit2CodeHash: Hex
  policyFactoryCodeHash: Hex
  /** Runtime code hash of every EIP-1167 clone of `implementation`. */
  cloneCodeHash: Hex
}

/** STANDING only: PER_OPERATION needs an ERC-1271 owner signature the account does not implement. */
export interface Direct4337PolicyTemplate {
  version: number
  token: Address
  treasury: Address
  operator: Address
  guardian: Address
  maxPerOperation: bigint
  maxPerDay: bigint
  lifetimeBudget: bigint
  policyTtlSeconds: number
  mode: 'STANDING'
  permittedOperations: Hex
}

export type Direct4337TokenCategory = 'STANDARD' | 'NO_RETURN' | 'RESET_FIRST'

/** One reviewed token. The category decides only whether it may be registered, never the call sequence. */
export interface Direct4337TokenEntry {
  chainId: number
  address: Address
  runtimeCodeHash: Hex
  category: Direct4337TokenCategory
  proxyImplementation?: Address
  reviewedAt: string
}

export interface Direct4337Settings {
  network: 'anvil-sepolia-fork' | 'sepolia'
  chainId: number
  generation: Direct4337Generation
  binding: Level2Binding
  policyTemplate: Direct4337PolicyTemplate
  tokens: readonly Direct4337TokenEntry[]
  issuance: { planTtlSeconds: bigint; minActiveWindowSeconds: bigint; confirmations: bigint }
  sponsor: Direct4337SponsorConfig
  budget: { level3DailyWei: bigint; sharedGlobalDailyWei: bigint }
  bundlerUrl: string
  minPaymasterStakeWei: bigint
  /** Shared with Level 2; never logged or serialized. */
  paymasterSignerKey: Hex
}

/** Level 3 specific environment, read by `config.ts`. */
export interface Direct4337EnvInput {
  enabled: boolean
  configPath: string | undefined
  dailyBudgetWei: bigint | undefined
  maxFeeWei: bigint | undefined
}

/** The Level 2 / sponsor settings Level 3 must share and may not loosen. */
export interface Direct4337SharedInput {
  chainId: number
  allowedTokens: readonly Address[]
  bundlerUrl: string | undefined
  paymaster: Address | undefined
  paymasterSignerKey: Hex | undefined
  paymasterValiditySeconds: number
  paymasterVerificationGasLimit: bigint
  minPaymasterStakeWei: bigint | undefined
  globalDailyWei: bigint | undefined
  maxOpCostWei: bigint
  maxOpGas: bigint
  maxPreVerificationGas: bigint
  maxPriorityFeeWei: bigint
}

export type Direct4337Resolution =
  | { enabled: false; problems: readonly string[] }
  | { enabled: true; settings: Direct4337Settings }

function disabled(...problems: string[]): Direct4337Resolution {
  return { enabled: false, problems }
}

/** The non-secret deployment record (the JSON file), normalized; what provisioning and deployment use. */
export type Direct4337DeploymentConfig = Pick<
  Direct4337Settings,
  'network' | 'chainId' | 'generation' | 'policyTemplate' | 'tokens' | 'issuance'
>

/** Parses and normalizes the JSON file. Checks that need no shared Level 2 values happen here. */
export function parseDirect4337ConfigFile(
  json: unknown,
): { ok: true; config: Direct4337DeploymentConfig } | { ok: false; problems: string[] } {
  const parsed = fileSchema.safeParse(json)
  if (!parsed.success)
    return { ok: false, problems: parsed.error.issues.map((issue) => `CONFIG_SCHEMA:${issue.path.join('.')}`) }
  const file = parsed.data
  const problems: string[] = []
  if (!isAddressEqual(file.generation.entryPoint, ENTRY_POINT_V07)) problems.push('ENTRYPOINT_NOT_V07')
  const seen = new Set<string>()
  for (const token of file.tokens) {
    const key = token.address.toLowerCase()
    if (seen.has(key)) problems.push('TOKEN_DUPLICATE')
    seen.add(key)
  }
  const t = file.policyTemplate
  if (!file.tokens.some((token) => isAddressEqual(token.address, t.token)))
    problems.push('POLICY_TOKEN_NOT_ALLOWLISTED')
  if (
    t.maxPerOperation === 0n ||
    t.maxPerOperation > t.maxPerDay ||
    t.maxPerDay > t.lifetimeBudget ||
    t.lifetimeBudget >= UINT160_LIMIT
  )
    problems.push('POLICY_BOUNDS_INVALID')
  const { planTtlSeconds, minActiveWindowSeconds } = file.issuance
  if (t.policyTtlSeconds <= planTtlSeconds + minActiveWindowSeconds) problems.push('POLICY_TTL_TOO_SHORT')
  if (problems.length > 0) return { ok: false, problems: [...new Set(problems)] }
  return {
    ok: true,
    config: {
      network: file.network,
      chainId: file.chainId,
      generation: { ...file.generation, cloneCodeHash: controlledAccountCodeHash(file.generation.implementation) },
      policyTemplate: { ...t, mode: 'STANDING' },
      tokens: file.tokens.map(
        ({ proxyImplementation, ...token }): Direct4337TokenEntry => ({
          ...token,
          chainId: file.chainId,
          ...(proxyImplementation === undefined ? {} : { proxyImplementation }),
        }),
      ),
      issuance: {
        planTtlSeconds: BigInt(planTtlSeconds),
        minActiveWindowSeconds: BigInt(minActiveWindowSeconds),
        confirmations: BigInt(file.issuance.confirmations),
      },
    },
  }
}

/** Serializes a deployment record back to the JSON file shape (inverse of `parseDirect4337ConfigFile`). */
export function serializeDirect4337ConfigFile(config: Direct4337DeploymentConfig): string {
  const { cloneCodeHash: _clone, ...generation } = config.generation
  const { mode: _mode, ...template } = config.policyTemplate
  return `${JSON.stringify(
    {
      schemaVersion: 1,
      network: config.network,
      chainId: config.chainId,
      generation,
      policyTemplate: {
        ...template,
        maxPerOperation: template.maxPerOperation.toString(),
        maxPerDay: template.maxPerDay.toString(),
        lifetimeBudget: template.lifetimeBudget.toString(),
      },
      tokens: config.tokens.map(({ chainId: _chainId, ...token }) => token),
      issuance: {
        planTtlSeconds: Number(config.issuance.planTtlSeconds),
        minActiveWindowSeconds: Number(config.issuance.minActiveWindowSeconds),
        confirmations: Number(config.issuance.confirmations),
      },
    },
    null,
    2,
  )}\n`
}

/**
 * Resolves the Level 3 Direct4337 settings. Off unless `LEVEL3_DIRECT4337_ENABLED=true`; when on, any
 * missing, malformed or inconsistent value disables the whole path (fail closed) and is reported as a
 * problem code — the path is never half-enabled.
 */
export function resolveDirect4337Settings(
  env: Direct4337EnvInput,
  readConfigFile: (path: string) => string,
  shared: Direct4337SharedInput,
): Direct4337Resolution {
  if (!env.enabled) return disabled('DISABLED')
  if (env.configPath === undefined) return disabled('CONFIG_PATH_REQUIRED')

  let text: string
  try {
    text = readConfigFile(env.configPath)
  } catch {
    return disabled('CONFIG_UNREADABLE')
  }
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return disabled('CONFIG_INVALID_JSON')
  }
  const parsed = parseDirect4337ConfigFile(json)
  if (!parsed.ok) return disabled(...parsed.problems)
  const file = parsed.config
  const problems: string[] = []

  if (file.chainId !== shared.chainId) problems.push('CHAIN_MISMATCH')
  const g = file.generation

  if (shared.paymaster === undefined) problems.push('SHARED_PAYMASTER_REQUIRED')
  else if (!isAddressEqual(shared.paymaster, g.paymaster)) problems.push('SHARED_PAYMASTER_MISMATCH')
  if (shared.paymasterSignerKey === undefined) problems.push('PAYMASTER_SIGNER_KEY_REQUIRED')
  else if (!isAddressEqual(privateKeyToAccount(shared.paymasterSignerKey).address, g.paymasterSigner))
    problems.push('PAYMASTER_SIGNER_MISMATCH')
  if (shared.bundlerUrl === undefined) problems.push('BUNDLER_URL_REQUIRED')
  if (shared.minPaymasterStakeWei === undefined) problems.push('MIN_PAYMASTER_STAKE_REQUIRED')

  if (shared.globalDailyWei === undefined || shared.globalDailyWei <= 0n)
    problems.push('SHARED_GLOBAL_BUDGET_REQUIRED')
  if (env.dailyBudgetWei === undefined || env.dailyBudgetWei <= 0n)
    problems.push('LEVEL3_DAILY_BUDGET_REQUIRED')
  else if (shared.globalDailyWei !== undefined && env.dailyBudgetWei > shared.globalDailyWei)
    problems.push('LEVEL3_BUDGET_EXCEEDS_SHARED_GLOBAL')
  if (env.maxFeeWei === undefined || env.maxFeeWei <= 0n) problems.push('LEVEL3_MAX_FEE_REQUIRED')

  for (const token of file.tokens) {
    if (!isAllowedToken(shared.allowedTokens, token.address)) problems.push('TOKEN_NOT_IN_SYNCNODE_TOKENS')
  }
  if (file.issuance.planTtlSeconds < BigInt(shared.paymasterValiditySeconds))
    problems.push('PLAN_TTL_SHORTER_THAN_PAYMASTER_VALIDITY')

  if (
    problems.length > 0 ||
    shared.paymasterSignerKey === undefined ||
    shared.bundlerUrl === undefined ||
    shared.minPaymasterStakeWei === undefined ||
    shared.globalDailyWei === undefined ||
    env.dailyBudgetWei === undefined ||
    env.maxFeeWei === undefined
  )
    return disabled(...new Set(problems))

  return {
    enabled: true,
    settings: {
      ...file,
      binding: {
        chainId: file.chainId,
        entryPoint: g.entryPoint,
        factory: g.factory,
        implementation: g.implementation,
        codeHash: g.cloneCodeHash,
        paymaster: g.paymaster,
        paymasterSigner: g.paymasterSigner,
        permit2: g.permit2,
      },
      sponsor: {
        maxCostWei: shared.maxOpCostWei,
        maxGas: shared.maxOpGas,
        maxPreVerificationGas: shared.maxPreVerificationGas,
        maxPriorityFeeWei: shared.maxPriorityFeeWei,
        maxFeeWei: env.maxFeeWei,
        verificationGas: shared.paymasterVerificationGasLimit,
        validitySeconds: BigInt(shared.paymasterValiditySeconds),
      },
      budget: { level3DailyWei: env.dailyBudgetWei, sharedGlobalDailyWei: shared.globalDailyWei },
      bundlerUrl: shared.bundlerUrl,
      minPaymasterStakeWei: shared.minPaymasterStakeWei,
      paymasterSignerKey: shared.paymasterSignerKey,
    },
  }
}
