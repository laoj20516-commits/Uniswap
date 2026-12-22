/**
 * Deployment config and switches of the Level 3 EOA path (design LEVEL3_EOA7702_AMBIRE_DESIGN.md §7,
 * §14). Off unless every input is present and consistent; problems are bounded codes, never raw text.
 */
import { getAddress, isAddress, isAddressEqual, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { z } from 'zod'
import { ENTRY_POINT_V07 } from '../../sponsored/plan.js'
import type { Eoa7702Binding } from './eoa7702Plan.js'
import type { Eoa7702AdmittedToken } from './tokenAdmission.js'

export const EOA7702_SEPOLIA_CHAIN_ID = 11155111

const address = z.string().regex(/^0x[0-9a-fA-F]{40}$/).transform((value): Address => getAddress(value))
const hash = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .refine((value) => !/^0x0{64}$/.test(value))
  .transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const uint = z.string().regex(/^[1-9]\d{0,76}$/).transform((value) => BigInt(value))

const tokenSchema = z
  .object({
    address,
    runtimeCodeHash: hash,
    approveSemantics: z.string(),
    admissionEvidence: z.string(),
    reviewedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    proxy: z
      .object({
        kind: z.literal('EIP1967'),
        implementation: address,
        implementationCodeHash: hash,
        upgradeRiskReview: z.string(),
      })
      .strict()
      .nullable(),
  })
  .strict()

const configSchema = z
  .object({
    version: z.literal(1),
    network: z.literal('sepolia'),
    chainId: z.number().int().positive(),
    generationId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    policyId: z.string().min(1).max(128),
    binding: z
      .object({
        entryPoint: address,
        paymaster: address,
        paymasterSigner: address,
        permit2: address,
        delegateImplementation: address,
        delegateCodeHash: hash,
      })
      .strict(),
    codeHashes: z.object({ entryPoint: hash, paymaster: hash, permit2: hash }).strict(),
    /** The trusted Level3PolicyFactory deploying owner = EOA PolicySpenders. */
    policyFactory: z.object({ address, codeHash: hash }).strict(),
    tokens: z.array(tokenSchema).min(1),
    policyTemplate: z
      .object({
        version: z.number().int().positive(),
        token: address,
        treasury: address,
        operator: address,
        guardian: address,
        maxPerOperation: uint,
        maxPerDay: uint,
        lifetimeBudget: uint,
        policyTtlSeconds: z.number().int().positive(),
        permittedOperations: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
      })
      .strict(),
    issuance: z
      .object({
        planTtlSeconds: z.number().int().positive(),
        minActiveWindowSeconds: z.number().int().positive(),
        confirmations: z.number().int().positive(),
      })
      .strict(),
  })
  .strict()

export interface Eoa7702Config {
  chainId: number
  generationId: string
  policyId: string
  binding: Eoa7702Binding
  codeHashes: { entryPoint: Hex; paymaster: Hex; permit2: Hex }
  policyFactory: { address: Address; codeHash: Hex }
  tokens: readonly Eoa7702AdmittedToken[]
  policyTemplate: z.output<typeof configSchema>['policyTemplate']
  issuance: z.output<typeof configSchema>['issuance']
}

/** Parses and checks the deployment config, including D6 option A token admission. */
export function parseEoa7702Config(json: unknown): { ok: true; config: Eoa7702Config } | { ok: false; problems: string[] } {
  const parsed = configSchema.safeParse(json)
  if (!parsed.success) return { ok: false, problems: parsed.error.issues.map((issue) => `CONFIG_SCHEMA:${issue.path.join('.')}`) }
  const c = parsed.data
  const problems: string[] = []
  if (c.chainId !== EOA7702_SEPOLIA_CHAIN_ID) problems.push('CHAIN_NOT_SEPOLIA')
  if (!isAddressEqual(c.binding.entryPoint, ENTRY_POINT_V07)) problems.push('ENTRYPOINT_NOT_V07')
  const seen = new Set<string>()
  const tokens: Eoa7702AdmittedToken[] = []
  for (const token of c.tokens) {
    const key = token.address.toLowerCase()
    if (seen.has(key)) problems.push('DUPLICATE_TOKEN')
    seen.add(key)
    if (token.approveSemantics !== 'REVERTS_ON_FAILURE') {
      problems.push('TOKEN_APPROVE_SEMANTICS_UNSUPPORTED')
      continue
    }
    if (!/^test\/.+\.t\.sol(:.+)?$/.test(token.admissionEvidence)) problems.push('TOKEN_EVIDENCE_REQUIRED')
    if (token.proxy !== null && token.proxy.upgradeRiskReview.trim().length < 20) problems.push('TOKEN_PROXY_REVIEW_REQUIRED')
    tokens.push({
      chainId: c.chainId,
      address: token.address,
      runtimeCodeHash: token.runtimeCodeHash,
      approveSemantics: 'REVERTS_ON_FAILURE',
      admissionEvidence: token.admissionEvidence,
      reviewedAt: token.reviewedAt,
      proxy: token.proxy,
    })
  }
  if (!tokens.some((token) => isAddressEqual(token.address, c.policyTemplate.token))) problems.push('POLICY_TOKEN_NOT_ADMITTED')
  if (c.policyTemplate.maxPerOperation > c.policyTemplate.maxPerDay || c.policyTemplate.maxPerDay > c.policyTemplate.lifetimeBudget)
    problems.push('POLICY_BOUNDS')
  if (problems.length > 0) return { ok: false, problems }
  return {
    ok: true,
    config: {
      chainId: c.chainId,
      generationId: c.generationId,
      policyId: c.policyId,
      binding: { chainId: c.chainId, ...c.binding },
      codeHashes: c.codeHashes,
      policyFactory: c.policyFactory,
      tokens,
      policyTemplate: c.policyTemplate,
      issuance: c.issuance,
    },
  }
}

export interface Eoa7702EnvInput {
  enabled: boolean
  configPath: string | undefined
  /** Comma-separated EOAs; required and non-empty. */
  allowedSenders: string | undefined
  dailyBudgetWei: bigint | undefined
  maxFeeWei: bigint | undefined
}

export interface Eoa7702SharedInput {
  chainId: number
  paymaster: Address | undefined
  paymasterSignerKey: Hex | undefined
  globalDailyWei: bigint | undefined
}

export interface Eoa7702Settings {
  config: Eoa7702Config
  allowedSenders: ReadonlySet<string>
  budget: { dailyWei: bigint; sharedGlobalDailyWei: bigint }
  maxFeeWei: bigint
  paymasterSignerKey: Hex
}

export type Eoa7702Resolution = { enabled: false; problems: string[] } | { enabled: true; settings: Eoa7702Settings }

export function resolveEoa7702Settings(
  env: Eoa7702EnvInput,
  readConfigFile: (path: string) => string,
  shared: Eoa7702SharedInput,
): Eoa7702Resolution {
  if (!env.enabled) return { enabled: false, problems: ['DISABLED'] }
  if (env.configPath === undefined) return { enabled: false, problems: ['CONFIG_PATH_REQUIRED'] }
  let json: unknown
  try {
    json = JSON.parse(readConfigFile(env.configPath))
  } catch {
    return { enabled: false, problems: ['CONFIG_UNREADABLE'] }
  }
  const parsed = parseEoa7702Config(json)
  if (!parsed.ok) return { enabled: false, problems: parsed.problems }
  const { config } = parsed
  const problems: string[] = []
  if (config.chainId !== shared.chainId) problems.push('CHAIN_MISMATCH')
  if (shared.paymaster === undefined || !isAddressEqual(shared.paymaster, config.binding.paymaster)) problems.push('SHARED_PAYMASTER_MISMATCH')
  if (shared.paymasterSignerKey === undefined || !isAddressEqual(privateKeyToAccount(shared.paymasterSignerKey).address, config.binding.paymasterSigner))
    problems.push('PAYMASTER_SIGNER_MISMATCH')
  const senders = (env.allowedSenders ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
  if (senders.length === 0) problems.push('ALLOWED_SENDERS_REQUIRED')
  if (senders.some((value) => !isAddress(value, { strict: false }))) problems.push('ALLOWED_SENDERS_INVALID')
  if (env.dailyBudgetWei === undefined || env.dailyBudgetWei <= 0n) problems.push('BUDGET_REQUIRED')
  if (shared.globalDailyWei === undefined || shared.globalDailyWei <= 0n) problems.push('SHARED_GLOBAL_BUDGET_REQUIRED')
  else if (env.dailyBudgetWei !== undefined && env.dailyBudgetWei > shared.globalDailyWei) problems.push('BUDGET_EXCEEDS_SHARED_GLOBAL')
  if (env.maxFeeWei === undefined || env.maxFeeWei <= 0n) problems.push('MAX_FEE_REQUIRED')
  if (
    problems.length > 0 ||
    env.dailyBudgetWei === undefined ||
    shared.globalDailyWei === undefined ||
    env.maxFeeWei === undefined ||
    shared.paymasterSignerKey === undefined
  )
    return { enabled: false, problems }
  return {
    enabled: true,
    settings: {
      config,
      allowedSenders: new Set(senders.map((value) => value.toLowerCase())),
      budget: { dailyWei: env.dailyBudgetWei, sharedGlobalDailyWei: shared.globalDailyWei },
      maxFeeWei: env.maxFeeWei,
      paymasterSignerKey: shared.paymasterSignerKey,
    },
  }
}
