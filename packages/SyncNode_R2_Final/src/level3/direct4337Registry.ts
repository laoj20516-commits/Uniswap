import type pg from 'pg'
import {
  encodeAbiParameters,
  getAddress,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseAbiParameters,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem'
import { z } from 'zod'
import { ACCOUNT_SALT, controlled4337AccountAbi, controlled4337FactoryAbi } from '../sponsored/accounts.js'
import type { Direct4337Settings } from './direct4337Config.js'
import { assertLevel3PolicyShape, hashLevel3PolicyStruct, type Level3Policy } from './policy.js'

export interface Direct4337RegistryEntry {
  chainId: number
  controller: Address
  executionAccount: Address
  generationId: string
  policyVersion: number
  policy: Level3Policy
  policyHash: Hex
  spender: Address
  spenderSalt: Hex
  status: 'ACTIVE' | 'RETIRED'
}

export type Direct4337RegistryInput = Omit<Direct4337RegistryEntry, 'status'>

export interface Direct4337Registry {
  register(entry: Direct4337RegistryInput): Promise<Direct4337RegistryEntry>
  /** The ACTIVE entry with the highest policy version, or null. */
  find(chainId: number, controller: Address): Promise<Direct4337RegistryEntry | null>
  retire(chainId: number, controller: Address, policyVersion: number): Promise<void>
}

/** Deterministic CREATE2 salt of a controller's PolicySpender for one policy version. */
export function direct4337SpenderSalt(chainId: number, controller: Address, policyVersion: number): Hex {
  return keccak256(
    encodeAbiParameters(parseAbiParameters('string, uint256, address, uint256'), [
      'SyncNode.Level3.Direct4337.spender',
      BigInt(chainId),
      getAddress(controller),
      BigInt(policyVersion),
    ]),
  )
}

const addressField = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform((value): Address => getAddress(value))
const hashField = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const uintField = z
  .string()
  .regex(/^\d{1,78}$/)
  .transform((value) => BigInt(value))
const storedPolicy = z
  .object({
    owner: addressField,
    token: addressField,
    permit2: addressField,
    treasury: addressField,
    operator: addressField,
    guardian: addressField,
    maxPerOperation: uintField,
    maxPerDay: uintField,
    lifetimeBudget: uintField,
    expiration: z.number().int().positive(),
    mode: z.enum(['PER_OPERATION', 'STANDING']),
    permittedOperations: hashField,
    version: z.number().int().positive(),
  })
  .strict()
const storedRow = z.object({
  chain_id: z.string().regex(/^\d+$/),
  controller: addressField,
  policy_version: z.number().int().positive(),
  generation_id: z.string().min(1),
  execution_account: addressField,
  spender: addressField,
  spender_salt: hashField,
  policy_hash: hashField,
  policy: z.string(),
  status: z.enum(['ACTIVE', 'RETIRED']),
})

function encodePolicy(policy: Level3Policy): string {
  return JSON.stringify(policy, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))
}

/** Database boundary: a row that does not parse, or whose stored hash no longer matches, is corrupt. */
function decodeRow(row: unknown): Direct4337RegistryEntry {
  const parsed = storedRow.safeParse(row)
  if (!parsed.success) {
    console.error(JSON.stringify({ event: 'level3-direct4337-registry-corrupt', code: 'ROW_SCHEMA' }))
    throw new Error('REGISTRY_CORRUPT')
  }
  let policyJson: unknown
  try {
    policyJson = JSON.parse(parsed.data.policy)
  } catch {
    console.error(JSON.stringify({ event: 'level3-direct4337-registry-corrupt', code: 'POLICY_JSON' }))
    throw new Error('REGISTRY_CORRUPT')
  }
  const policy = storedPolicy.safeParse(policyJson)
  if (!policy.success || hashLevel3PolicyStruct(policy.data) !== parsed.data.policy_hash) {
    console.error(JSON.stringify({ event: 'level3-direct4337-registry-corrupt', code: 'POLICY_HASH' }))
    throw new Error('REGISTRY_CORRUPT')
  }
  return {
    chainId: Number(parsed.data.chain_id),
    controller: parsed.data.controller,
    executionAccount: parsed.data.execution_account,
    generationId: parsed.data.generation_id,
    policyVersion: parsed.data.policy_version,
    policy: policy.data,
    policyHash: parsed.data.policy_hash,
    spender: parsed.data.spender,
    spenderSalt: parsed.data.spender_salt,
    status: parsed.data.status,
  }
}

/** Shape checks that need no chain access; the provisioning script and issuance both run them. */
export function assertDirect4337RegistryInput(entry: Direct4337RegistryInput): void {
  assertLevel3PolicyShape(entry.policy)
  if (!Number.isSafeInteger(entry.chainId) || entry.chainId <= 0) throw new Error('REGISTRY_CHAIN_INVALID')
  if (entry.policy.mode !== 'STANDING') throw new Error('REGISTRY_MODE_UNSUPPORTED')
  if (!isAddressEqual(entry.policy.owner, entry.executionAccount)) throw new Error('REGISTRY_OWNER_MISMATCH')
  if (isAddressEqual(entry.controller, entry.executionAccount)) throw new Error('REGISTRY_OWNER_MISMATCH')
  if (entry.policy.version !== entry.policyVersion) throw new Error('REGISTRY_VERSION_MISMATCH')
  if (hashLevel3PolicyStruct(entry.policy) !== entry.policyHash.toLowerCase())
    throw new Error('REGISTRY_POLICY_HASH_MISMATCH')
  if (direct4337SpenderSalt(entry.chainId, entry.controller, entry.policyVersion) !== entry.spenderSalt.toLowerCase())
    throw new Error('REGISTRY_SALT_MISMATCH')
}

export class PostgresDirect4337Registry implements Direct4337Registry {
  constructor(private readonly pool: pg.Pool) {}

  async register(entry: Direct4337RegistryInput): Promise<Direct4337RegistryEntry> {
    assertDirect4337RegistryInput(entry)
    await this.pool.query(
      `INSERT INTO level3_direct_registry
         (chain_id, controller, policy_version, generation_id, execution_account, spender, spender_salt, policy_hash, policy, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'ACTIVE')
       ON CONFLICT (chain_id, controller, policy_version) DO NOTHING`,
      [
        String(entry.chainId),
        entry.controller.toLowerCase(),
        entry.policyVersion,
        entry.generationId,
        entry.executionAccount.toLowerCase(),
        entry.spender.toLowerCase(),
        entry.spenderSalt.toLowerCase(),
        entry.policyHash.toLowerCase(),
        encodePolicy(entry.policy),
      ],
    )
    const stored = await this.pool.query(
      'SELECT * FROM level3_direct_registry WHERE chain_id=$1 AND controller=$2 AND policy_version=$3',
      [String(entry.chainId), entry.controller.toLowerCase(), entry.policyVersion],
    )
    const current = decodeRow(stored.rows[0])
    if (
      current.generationId !== entry.generationId ||
      !isAddressEqual(current.executionAccount, entry.executionAccount) ||
      !isAddressEqual(current.spender, entry.spender) ||
      current.policyHash !== entry.policyHash.toLowerCase()
    )
      throw new Error('REGISTRY_CONFLICT')
    return current
  }

  async find(chainId: number, controller: Address): Promise<Direct4337RegistryEntry | null> {
    const result = await this.pool.query(
      `SELECT * FROM level3_direct_registry WHERE chain_id=$1 AND controller=$2 AND status='ACTIVE'
       ORDER BY policy_version DESC LIMIT 1`,
      [String(chainId), controller.toLowerCase()],
    )
    return result.rows[0] === undefined ? null : decodeRow(result.rows[0])
  }

  async retire(chainId: number, controller: Address, policyVersion: number): Promise<void> {
    await this.pool.query(
      `UPDATE level3_direct_registry SET status='RETIRED'
       WHERE chain_id=$1 AND controller=$2 AND policy_version=$3`,
      [String(chainId), controller.toLowerCase(), policyVersion],
    )
  }
}

export interface Direct4337RegistryReads {
  getCode(address: Address): Promise<Hex | undefined>
  accountController(account: Address): Promise<Address>
  factoryAccountAddress(factory: Address, controller: Address, salt: bigint): Promise<Address>
  predictPolicySpender(policyFactory: Address, policy: Level3Policy, salt: Hex): Promise<Address>
  spenderState(spender: Address): Promise<{ policyHash: Hex; activated: boolean; revoked: boolean }>
}

function codeHashOf(code: Hex | undefined): Hex | null {
  return code === undefined || code === '0x' ? null : keccak256(code)
}

/**
 * Verifies a registry entry against the chain and the configured generation. The PolicySpender's
 * runtime code differs per deployment (immutables), so provenance is proven by the trusted factory's
 * CREATE2 prediction plus the on-chain POLICY_HASH, not by one fixed code hash.
 */
export async function verifyDirect4337RegistryEntry(
  entry: Direct4337RegistryInput,
  settings: Pick<Direct4337Settings, 'chainId' | 'generation' | 'tokens'>,
  reads: Direct4337RegistryReads,
): Promise<{ ok: true; spenderCodeHash: Hex } | { ok: false; errors: string[] }> {
  try {
    assertDirect4337RegistryInput(entry)
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : 'REGISTRY_INPUT_INVALID'] }
  }
  const g = settings.generation
  const errors: string[] = []
  if (entry.chainId !== settings.chainId) errors.push('REGISTRY_CHAIN_MISMATCH')
  if (entry.generationId !== g.id) errors.push('REGISTRY_GENERATION_MISMATCH')
  if (!isAddressEqual(entry.policy.permit2, g.permit2)) errors.push('REGISTRY_PERMIT2_MISMATCH')
  if (!settings.tokens.some((token) => isAddressEqual(token.address, entry.policy.token)))
    errors.push('REGISTRY_TOKEN_NOT_ALLOWLISTED')
  if (errors.length > 0) return { ok: false, errors }

  const [policyFactoryCode, accountCode, spenderCode] = await Promise.all([
    reads.getCode(g.policyFactory),
    reads.getCode(entry.executionAccount),
    reads.getCode(entry.spender),
  ])
  if (codeHashOf(policyFactoryCode) !== g.policyFactoryCodeHash) errors.push('POLICY_FACTORY_CODE_MISMATCH')
  if (codeHashOf(accountCode) !== g.cloneCodeHash) errors.push('ACCOUNT_NOT_DEPLOYED_OR_WRONG_GENERATION')
  const spenderCodeHash = codeHashOf(spenderCode)
  if (spenderCodeHash === null) errors.push('SPENDER_NOT_DEPLOYED')
  if (errors.length > 0 || spenderCodeHash === null) return { ok: false, errors }

  const [predictedAccount, controller, predictedSpender, state] = await Promise.all([
    reads.factoryAccountAddress(g.factory, entry.controller, ACCOUNT_SALT),
    reads.accountController(entry.executionAccount),
    reads.predictPolicySpender(g.policyFactory, entry.policy, entry.spenderSalt),
    reads.spenderState(entry.spender),
  ])
  if (!isAddressEqual(predictedAccount, entry.executionAccount)) errors.push('ACCOUNT_ADDRESS_MISMATCH')
  if (!isAddressEqual(controller, entry.controller)) errors.push('ACCOUNT_CONTROLLER_MISMATCH')
  if (!isAddressEqual(predictedSpender, entry.spender)) errors.push('SPENDER_PROVENANCE_MISMATCH')
  if (state.policyHash.toLowerCase() !== entry.policyHash.toLowerCase()) errors.push('SPENDER_POLICY_HASH_MISMATCH')
  if (state.revoked) errors.push('SPENDER_REVOKED')
  return errors.length > 0 ? { ok: false, errors } : { ok: true, spenderCodeHash }
}

const POLICY_TUPLE =
  '(address owner,address token,address permit2,address treasury,address operator,address guardian,' +
  'uint256 maxPerOperation,uint256 maxPerDay,uint256 lifetimeBudget,uint48 expiration,uint8 mode,' +
  'bytes32 permittedOperations,uint256 version)'
export const level3PolicyFactoryAbi = parseAbi([
  `function deploy(${POLICY_TUPLE} policy, bytes32 salt) returns (address)`,
  `function predictAddress(${POLICY_TUPLE} policy, bytes32 salt) view returns (address)`,
])
export const level3PolicySpenderStateAbi = parseAbi([
  'function POLICY_HASH() view returns (bytes32)',
  'function activated() view returns (bool)',
  'function revoked() view returns (bool)',
])

export function level3PolicyTuple(policy: Level3Policy) {
  return {
    owner: getAddress(policy.owner),
    token: getAddress(policy.token),
    permit2: getAddress(policy.permit2),
    treasury: getAddress(policy.treasury),
    operator: getAddress(policy.operator),
    guardian: getAddress(policy.guardian),
    maxPerOperation: policy.maxPerOperation,
    maxPerDay: policy.maxPerDay,
    lifetimeBudget: policy.lifetimeBudget,
    expiration: policy.expiration,
    mode: policy.mode === 'STANDING' ? 1 : 0,
    permittedOperations: policy.permittedOperations,
    version: BigInt(policy.version),
  }
}

/** Server-side only: the RPC URL may carry provider credentials. */
export function createDirect4337RegistryReads(client: PublicClient): Direct4337RegistryReads {
  return {
    getCode: (address) => client.getCode({ address }),
    accountController: (account) =>
      client.readContract({ address: account, abi: controlled4337AccountAbi, functionName: 'controller' }),
    factoryAccountAddress: (factory, controller, salt) =>
      client.readContract({
        address: factory,
        abi: controlled4337FactoryAbi,
        functionName: 'getAddress',
        args: [controller, salt],
      }),
    predictPolicySpender: (policyFactory, policy, salt) =>
      client.readContract({
        address: policyFactory,
        abi: level3PolicyFactoryAbi,
        functionName: 'predictAddress',
        args: [level3PolicyTuple(policy), salt],
      }),
    async spenderState(spender) {
      const [policyHash, activated, revoked] = await Promise.all([
        client.readContract({ address: spender, abi: level3PolicySpenderStateAbi, functionName: 'POLICY_HASH' }),
        client.readContract({ address: spender, abi: level3PolicySpenderStateAbi, functionName: 'activated' }),
        client.readContract({ address: spender, abi: level3PolicySpenderStateAbi, functionName: 'revoked' }),
      ])
      return { policyHash, activated, revoked }
    },
  }
}
