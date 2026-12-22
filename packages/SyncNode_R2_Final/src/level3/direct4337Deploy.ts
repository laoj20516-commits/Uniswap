import { getAddress, isAddressEqual, keccak256, type Address, type Hex } from 'viem'
import { z } from 'zod'
import { controlledAccountCodeHash } from '../sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../sponsored/plan.js'
import {
  parseDirect4337ConfigFile,
  serializeDirect4337ConfigFile,
  type Direct4337DeploymentConfig,
} from './direct4337Config.js'

const addressField = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value): Address => getAddress(value))

/** What an operator asks for; addresses of the new generation and every code hash are filled in on chain. */
const requestSchema = z
  .object({
    network: z.enum(['anvil-sepolia-fork', 'sepolia']),
    chainId: z.number().int().positive(),
    generationId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
    paymaster: addressField,
    paymasterSigner: addressField,
    permit2: addressField,
    policyTemplate: z.record(z.unknown()),
    tokens: z
      .array(
        z
          .object({
            address: addressField,
            category: z.enum(['STANDARD', 'NO_RETURN', 'RESET_FIRST']),
            proxyImplementation: addressField.optional(),
            reviewedAt: z.string(),
          })
          .strict(),
      )
      .min(1),
    issuance: z.record(z.unknown()),
  })
  .strict()

export type Direct4337DeployRequest = z.infer<typeof requestSchema>

export function parseDirect4337DeployRequest(
  json: unknown,
): { ok: true; request: Direct4337DeployRequest } | { ok: false; problems: string[] } {
  const parsed = requestSchema.safeParse(json)
  return parsed.success
    ? { ok: true, request: parsed.data }
    : { ok: false, problems: parsed.error.issues.map((issue) => `REQUEST_SCHEMA:${issue.path.join('.')}`) }
}

export interface Direct4337GenerationReads {
  chainId(): Promise<number>
  getCode(address: Address): Promise<Hex | undefined>
  paymasterInfo(paymaster: Address): Promise<{ entryPoint: Address; verifyingSigner: Address }>
  factoryImplementation(factory: Address): Promise<Address>
  implementationPolicy(implementation: Address): Promise<{
    entryPoint: Address
    expectedPaymaster: Address
    permit2: Address
    factory: Address
  }>
}

export interface Direct4337DeployChain extends Direct4337GenerationReads {
  /** Sends the creation transaction, waits for its receipt and returns the created address. */
  deployAccountFactory(entryPoint: Address, paymaster: Address, permit2: Address): Promise<Address>
  deployPolicyFactory(): Promise<Address>
}

function hashOf(code: Hex | undefined): Hex | null {
  return code === undefined || code === '0x' ? null : keccak256(code)
}

/**
 * Re-verifies a deployment record against the chain: every pinned runtime code hash, the factory's
 * implementation, the implementation's immutables (EntryPoint, shared paymaster, Permit2, factory),
 * the shared paymaster's EntryPoint and signer, and each allowlisted token's runtime code hash.
 */
export async function verifyDirect4337Generation(
  config: Direct4337DeploymentConfig,
  reads: Direct4337GenerationReads,
): Promise<string[]> {
  const g = config.generation
  const errors: string[] = []
  if ((await reads.chainId()) !== config.chainId) return ['CHAIN_MISMATCH']
  const pins: [Address, Hex, string][] = [
    [g.entryPoint, g.entryPointCodeHash, 'ENTRYPOINT_CODE_MISMATCH'],
    [g.implementation, g.implementationCodeHash, 'IMPLEMENTATION_CODE_MISMATCH'],
    [g.paymaster, g.paymasterCodeHash, 'PAYMASTER_CODE_MISMATCH'],
    [g.permit2, g.permit2CodeHash, 'PERMIT2_CODE_MISMATCH'],
    [g.policyFactory, g.policyFactoryCodeHash, 'POLICY_FACTORY_CODE_MISMATCH'],
  ]
  for (const [address, expected, code] of pins) {
    if (hashOf(await reads.getCode(address)) !== expected) errors.push(code)
  }
  if (hashOf(await reads.getCode(g.factory)) === null) errors.push('FACTORY_NOT_DEPLOYED')
  if (errors.length > 0) return errors

  if (!isAddressEqual(await reads.factoryImplementation(g.factory), g.implementation))
    errors.push('FACTORY_IMPLEMENTATION_MISMATCH')
  if (controlledAccountCodeHash(g.implementation) !== g.cloneCodeHash) errors.push('CLONE_CODE_HASH_MISMATCH')
  const policy = await reads.implementationPolicy(g.implementation)
  if (!isAddressEqual(policy.entryPoint, ENTRY_POINT_V07)) errors.push('ACCOUNT_ENTRYPOINT_MISMATCH')
  if (!isAddressEqual(policy.expectedPaymaster, g.paymaster)) errors.push('ACCOUNT_PAYMASTER_MISMATCH')
  if (!isAddressEqual(policy.permit2, g.permit2)) errors.push('ACCOUNT_PERMIT2_MISMATCH')
  if (!isAddressEqual(policy.factory, g.factory)) errors.push('ACCOUNT_FACTORY_MISMATCH')
  const paymaster = await reads.paymasterInfo(g.paymaster)
  if (!isAddressEqual(paymaster.entryPoint, ENTRY_POINT_V07)) errors.push('PAYMASTER_ENTRYPOINT_MISMATCH')
  if (!isAddressEqual(paymaster.verifyingSigner, g.paymasterSigner)) errors.push('PAYMASTER_SIGNER_MISMATCH')
  for (const token of config.tokens) {
    if (hashOf(await reads.getCode(token.address)) !== token.runtimeCodeHash) errors.push('TOKEN_CODE_MISMATCH')
  }
  return [...new Set(errors)]
}

/**
 * Deploys one Level 3 account generation (Controlled4337AccountFactory pinned to the shared Level 2
 * paymaster, plus Level3PolicyFactory) and returns its deployment record. Idempotent: with an
 * existing record it only re-verifies; a record that disagrees with the request or the chain is
 * refused, never overwritten.
 */
export async function deployDirect4337Generation(args: {
  request: Direct4337DeployRequest
  existing: Direct4337DeploymentConfig | null
  chain: Direct4337DeployChain
  log: (event: Record<string, unknown>) => void
}): Promise<{ config: Direct4337DeploymentConfig; deployed: boolean }> {
  const { request, chain } = args
  if ((await chain.chainId()) !== request.chainId) throw new Error('CHAIN_MISMATCH')
  for (const [address, code] of [
    [ENTRY_POINT_V07, 'ENTRYPOINT_NOT_DEPLOYED'],
    [request.permit2, 'PERMIT2_NOT_DEPLOYED'],
    [request.paymaster, 'PAYMASTER_NOT_DEPLOYED'],
  ] as const) {
    if (hashOf(await chain.getCode(address)) === null) throw new Error(code)
  }
  const paymaster = await chain.paymasterInfo(request.paymaster)
  if (!isAddressEqual(paymaster.entryPoint, ENTRY_POINT_V07)) throw new Error('PAYMASTER_ENTRYPOINT_MISMATCH')
  if (!isAddressEqual(paymaster.verifyingSigner, request.paymasterSigner)) throw new Error('PAYMASTER_SIGNER_MISMATCH')

  if (args.existing !== null) {
    const e = args.existing
    const candidate = await recordFor(request, e.generation.factory, e.generation.implementation, e.generation.policyFactory, chain)
    if (serializeDirect4337ConfigFile(candidate) !== serializeDirect4337ConfigFile(e))
      throw new Error('EXISTING_RECORD_MISMATCH')
    const errors = await verifyDirect4337Generation(e, chain)
    if (errors.length > 0) throw new Error(`EXISTING_RECORD_UNVERIFIED:${errors.join(',')}`)
    args.log({ event: 'level3-direct4337-generation-reused', generation: e.generation.id, factory: e.generation.factory })
    return { config: e, deployed: false }
  }

  const factory = await chain.deployAccountFactory(ENTRY_POINT_V07, request.paymaster, request.permit2)
  const implementation = await chain.factoryImplementation(factory)
  const policyFactory = await chain.deployPolicyFactory()
  const config = await recordFor(request, factory, implementation, policyFactory, chain)
  const errors = await verifyDirect4337Generation(config, chain)
  if (errors.length > 0) throw new Error(`DEPLOYMENT_UNVERIFIED:${errors.join(',')}`)
  args.log({ event: 'level3-direct4337-generation-deployed', generation: config.generation.id, factory, policyFactory })
  return { config, deployed: true }
}

async function recordFor(
  request: Direct4337DeployRequest,
  factory: Address,
  implementation: Address,
  policyFactory: Address,
  chain: Direct4337GenerationReads,
): Promise<Direct4337DeploymentConfig> {
  const codeHash = async (address: Address, code: string): Promise<Hex> => {
    const hash = hashOf(await chain.getCode(address))
    if (hash === null) throw new Error(code)
    return hash
  }
  const tokens = []
  for (const token of request.tokens) {
    tokens.push({ ...token, runtimeCodeHash: await codeHash(token.address, 'TOKEN_NOT_DEPLOYED') })
  }
  const parsed = parseDirect4337ConfigFile({
    schemaVersion: 1,
    network: request.network,
    chainId: request.chainId,
    generation: {
      id: request.generationId,
      entryPoint: ENTRY_POINT_V07,
      factory,
      implementation,
      paymaster: request.paymaster,
      paymasterSigner: request.paymasterSigner,
      permit2: request.permit2,
      policyFactory,
      entryPointCodeHash: await codeHash(ENTRY_POINT_V07, 'ENTRYPOINT_NOT_DEPLOYED'),
      implementationCodeHash: await codeHash(implementation, 'IMPLEMENTATION_NOT_DEPLOYED'),
      paymasterCodeHash: await codeHash(request.paymaster, 'PAYMASTER_NOT_DEPLOYED'),
      permit2CodeHash: await codeHash(request.permit2, 'PERMIT2_NOT_DEPLOYED'),
      policyFactoryCodeHash: await codeHash(policyFactory, 'POLICY_FACTORY_NOT_DEPLOYED'),
    },
    policyTemplate: request.policyTemplate,
    tokens,
    issuance: request.issuance,
  })
  if (!parsed.ok) throw new Error(`RECORD_INVALID:${parsed.problems.join(',')}`)
  return parsed.config
}
