import type pg from 'pg'
import { encodeAbiParameters, getAddress, isAddressEqual, keccak256, parseAbiParameters, type Address, type Hex, type PublicClient } from 'viem'
import { z } from 'zod'
import { level3PolicyFactoryAbi, level3PolicySpenderStateAbi, level3PolicyTuple } from '../direct4337Registry.js'
import { assertLevel3PolicyShape, hashLevel3PolicyStruct, type Level3Policy } from '../policy.js'
import { classifyEoa7702Code } from './ambireAccount7702.js'
import type { Eoa7702Config } from './eoa7702Config.js'
import { findAdmittedToken, verifyAdmittedTokenOnChain, type Eoa7702TokenReads } from './tokenAdmission.js'

/** One owner's PolicySpender for one policy version; the owner is controller, executor and Policy owner. */
export interface Eoa7702RegistryEntry {
  chainId: number
  owner: Address
  generationId: string
  policyVersion: number
  policy: Level3Policy
  policyHash: Hex
  spender: Address
  spenderSalt: Hex
  /** Full runtime codehash pinned at registration; absent on rows registered before pinning. */
  spenderCodeHash?: Hex
  status: 'ACTIVE' | 'RETIRED'
}

export type Eoa7702RegistryInput = Omit<Eoa7702RegistryEntry, 'status'>

/** CREATE2 salt of an owner's PolicySpender; a domain separate from Direct4337's. */
export function eoa7702SpenderSalt(chainId: number, owner: Address, policyVersion: number): Hex {
  return keccak256(
    encodeAbiParameters(parseAbiParameters('string, uint256, address, uint256'), [
      'SyncNode.Level3.Eoa7702.spender',
      BigInt(chainId),
      getAddress(owner),
      BigInt(policyVersion),
    ]),
  )
}

/** Checks that need no chain access; provisioning and issuance both run them. */
export function assertEoa7702RegistryInput(entry: Eoa7702RegistryInput): void {
  assertLevel3PolicyShape(entry.policy)
  if (!Number.isSafeInteger(entry.chainId) || entry.chainId <= 0) throw new Error('REGISTRY_CHAIN_INVALID')
  if (entry.policy.mode !== 'STANDING') throw new Error('REGISTRY_MODE_UNSUPPORTED')
  if (!isAddressEqual(entry.policy.owner, entry.owner)) throw new Error('REGISTRY_OWNER_MISMATCH')
  if (entry.policy.version !== entry.policyVersion) throw new Error('REGISTRY_VERSION_MISMATCH')
  if (hashLevel3PolicyStruct(entry.policy).toLowerCase() !== entry.policyHash.toLowerCase()) throw new Error('REGISTRY_POLICY_HASH_MISMATCH')
  if (entry.spenderSalt.toLowerCase() !== eoa7702SpenderSalt(entry.chainId, entry.owner, entry.policyVersion).toLowerCase())
    throw new Error('REGISTRY_SALT_MISMATCH')
}

const addressField = z.string().regex(/^0x[0-9a-fA-F]{40}$/i).transform((value): Address => getAddress(value))
const hashField = z.string().regex(/^0x[0-9a-fA-F]{64}$/).transform((value): Hex => `0x${value.slice(2).toLowerCase()}`)
const uintField = z.string().regex(/^\d{1,78}$/).transform((value) => BigInt(value))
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
  owner: addressField,
  policy_version: z.number().int().positive(),
  generation_id: z.string().min(1),
  spender: addressField,
  spender_salt: hashField,
  policy_hash: hashField,
  policy: z.string(),
  status: z.enum(['ACTIVE', 'RETIRED']),
  spender_code_hash: hashField.nullable(),
})

function encodePolicy(policy: Level3Policy): string {
  return JSON.stringify(policy, (_key, value: unknown) => (typeof value === 'bigint' ? value.toString() : value))
}

/** A row that does not parse, or whose stored hash no longer matches its policy, is corrupt. */
function decodeRow(row: unknown): Eoa7702RegistryEntry {
  const parsed = storedRow.safeParse(row)
  if (!parsed.success) throw new Error('REGISTRY_CORRUPT')
  let policyJson: unknown
  try {
    policyJson = JSON.parse(parsed.data.policy)
  } catch {
    throw new Error('REGISTRY_CORRUPT')
  }
  const policy = storedPolicy.safeParse(policyJson)
  if (!policy.success || hashLevel3PolicyStruct(policy.data) !== parsed.data.policy_hash) throw new Error('REGISTRY_CORRUPT')
  return {
    chainId: Number(parsed.data.chain_id),
    owner: parsed.data.owner,
    generationId: parsed.data.generation_id,
    policyVersion: parsed.data.policy_version,
    policy: policy.data,
    policyHash: parsed.data.policy_hash,
    spender: parsed.data.spender,
    spenderSalt: parsed.data.spender_salt,
    ...(parsed.data.spender_code_hash === null ? {} : { spenderCodeHash: parsed.data.spender_code_hash }),
    status: parsed.data.status,
  }
}

function sameEntry(left: Eoa7702RegistryInput, right: Eoa7702RegistryInput): boolean {
  return (
    left.spenderCodeHash?.toLowerCase() === right.spenderCodeHash?.toLowerCase() &&
    left.chainId === right.chainId &&
    isAddressEqual(left.owner, right.owner) &&
    left.generationId === right.generationId &&
    left.policyVersion === right.policyVersion &&
    left.policyHash.toLowerCase() === right.policyHash.toLowerCase() &&
    isAddressEqual(left.spender, right.spender) &&
    left.spenderSalt.toLowerCase() === right.spenderSalt.toLowerCase() &&
    encodePolicy(left.policy) === encodePolicy(right.policy)
  )
}

const COLUMNS = 'chain_id, owner, policy_version, generation_id, spender, spender_salt, policy_hash, policy, status, spender_code_hash'

/** Written only by provisioning after on-chain verification; an existing, different row is never overwritten. */
export class PostgresEoa7702Registry {
  constructor(private readonly pool: pg.Pool) {}

  async register(entry: Eoa7702RegistryInput): Promise<Eoa7702RegistryEntry> {
    assertEoa7702RegistryInput(entry)
    if (entry.spenderCodeHash === undefined) throw new Error('REGISTRY_CODE_HASH_REQUIRED')
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const taken = await client.query(
        `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND spender=$2 FOR UPDATE`,
        [String(entry.chainId), entry.spender.toLowerCase()],
      )
      if (taken.rows[0] !== undefined && !sameEntry(decodeRow(taken.rows[0]), entry)) throw new Error('REGISTRY_CONFLICT')
      await client.query(
        `INSERT INTO level3_eoa7702_registry (${COLUMNS}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'ACTIVE',$9) ON CONFLICT (chain_id, owner, policy_version) DO NOTHING`,
        [
          String(entry.chainId),
          entry.owner.toLowerCase(),
          entry.policyVersion,
          entry.generationId,
          entry.spender.toLowerCase(),
          entry.spenderSalt.toLowerCase(),
          entry.policyHash.toLowerCase(),
          encodePolicy(entry.policy),
          entry.spenderCodeHash.toLowerCase(),
        ],
      )
      const result = await client.query(
        `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND owner=$2 AND policy_version=$3`,
        [String(entry.chainId), entry.owner.toLowerCase(), entry.policyVersion],
      )
      const stored = decodeRow(result.rows[0])
      if (!sameEntry(stored, entry)) throw new Error('REGISTRY_CONFLICT')
      await client.query('COMMIT')
      return stored
    } catch (error) {
      await client.query('ROLLBACK')
      throw error instanceof Error && /^REGISTRY_/.test(error.message) ? error : new Error('REGISTRY_CONFLICT')
    } finally {
      client.release()
    }
  }

  /**
   * Pins the runtime codehash of a row registered before pinning existed. Only an unpinned row of
   * exactly this spender is written; an equal pin is a no-op, a different one is a conflict.
   */
  async pinSpenderCodeHash(entry: Eoa7702RegistryEntry, codeHash: Hex): Promise<Eoa7702RegistryEntry> {
    if (!/^0x[0-9a-fA-F]{64}$/.test(codeHash)) throw new Error('REGISTRY_CODE_HASH_INVALID')
    await this.pool.query(
      'UPDATE level3_eoa7702_registry SET spender_code_hash=$5 WHERE chain_id=$1 AND owner=$2 AND policy_version=$3 AND spender=$4 AND spender_code_hash IS NULL',
      [String(entry.chainId), entry.owner.toLowerCase(), entry.policyVersion, entry.spender.toLowerCase(), codeHash.toLowerCase()],
    )
    const result = await this.pool.query(
      `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND owner=$2 AND policy_version=$3`,
      [String(entry.chainId), entry.owner.toLowerCase(), entry.policyVersion],
    )
    const stored = decodeRow(result.rows[0])
    if (!isAddressEqual(stored.spender, entry.spender) || stored.spenderCodeHash?.toLowerCase() !== codeHash.toLowerCase())
      throw new Error('REGISTRY_CONFLICT')
    return stored
  }

  /** The ACTIVE entry with the highest policy version, or null. */
  async find(chainId: number, owner: Address): Promise<Eoa7702RegistryEntry | null> {
    const result = await this.pool.query(
      `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND owner=$2 AND status='ACTIVE' ORDER BY policy_version DESC LIMIT 1`,
      [String(chainId), owner.toLowerCase()],
    )
    return result.rows[0] === undefined ? null : decodeRow(result.rows[0])
  }

  /** Every row of one owner on one chain, any status, lowest policy version first. */
  async list(chainId: number, owner: Address): Promise<Eoa7702RegistryEntry[]> {
    const result = await this.pool.query(
      `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND owner=$2 ORDER BY policy_version ASC`,
      [String(chainId), owner.toLowerCase()],
    )
    return result.rows.map(decodeRow)
  }

  async retire(chainId: number, owner: Address, policyVersion: number): Promise<void> {
    await this.pool.query(
      "UPDATE level3_eoa7702_registry SET status='RETIRED' WHERE chain_id=$1 AND owner=$2 AND policy_version=$3",
      [String(chainId), owner.toLowerCase(), policyVersion],
    )
  }

  /**
   * Retires exactly one row in one transaction: chain, owner, version and spender must match, and the
   * successor row must still be ACTIVE with the same spender and pinned codehash. Nothing else is
   * written; a row that is already RETIRED is left as is.
   */
  async retireExact(
    target: { chainId: number; owner: Address; policyVersion: number; spender: Address },
    successor: { policyVersion: number; spender: Address; spenderCodeHash: Hex },
  ): Promise<'RETIRED' | 'UNCHANGED'> {
    const client = await this.pool.connect()
    try {
      await client.query('BEGIN')
      const rows = await client.query(
        `SELECT ${COLUMNS} FROM level3_eoa7702_registry WHERE chain_id=$1 AND owner=$2 AND policy_version = ANY($3::int[]) FOR UPDATE`,
        [String(target.chainId), target.owner.toLowerCase(), [target.policyVersion, successor.policyVersion]],
      )
      const entries = rows.rows.map(decodeRow)
      const current = entries.find((row) => row.policyVersion === target.policyVersion)
      const next = entries.find((row) => row.policyVersion === successor.policyVersion)
      if (current === undefined || !isAddressEqual(current.spender, target.spender)) throw new Error('REGISTRY_CONFLICT')
      if (
        next === undefined ||
        next.status !== 'ACTIVE' ||
        !isAddressEqual(next.spender, successor.spender) ||
        next.spenderCodeHash?.toLowerCase() !== successor.spenderCodeHash.toLowerCase()
      )
        throw new Error('REGISTRY_CONFLICT')
      if (current.status === 'RETIRED') {
        await client.query('COMMIT')
        return 'UNCHANGED'
      }
      const updated = await client.query(
        "UPDATE level3_eoa7702_registry SET status='RETIRED' WHERE chain_id=$1 AND owner=$2 AND policy_version=$3 AND spender=$4 AND status='ACTIVE'",
        [String(target.chainId), target.owner.toLowerCase(), target.policyVersion, target.spender.toLowerCase()],
      )
      if (updated.rowCount !== 1) throw new Error('REGISTRY_CONFLICT')
      await client.query('COMMIT')
      return 'RETIRED'
    } catch (error) {
      await client.query('ROLLBACK')
      throw error instanceof Error && /^REGISTRY_/.test(error.message) ? error : new Error('REGISTRY_CONFLICT')
    } finally {
      client.release()
    }
  }
}

export interface Eoa7702RegistryReads extends Eoa7702TokenReads {
  predictPolicySpender(policyFactory: Address, policy: Level3Policy, salt: Hex): Promise<Address>
  spenderState(spender: Address): Promise<{ policyHash: Hex; activated: boolean; revoked: boolean }>
}

function codeHashOf(code: Hex | undefined): Hex | null {
  return code === undefined || code === '0x' ? null : keccak256(code)
}

/**
 * Verifies an entry against the chain and the config: admitted token (D6 option A) still matching on
 * chain, trusted factory code, CREATE2 provenance of the spender, its POLICY_HASH, and an owner that
 * is an EOA (no code, or delegated to the configured implementation) — never a contract account.
 */
export async function verifyEoa7702RegistryEntry(
  entry: Eoa7702RegistryInput,
  config: Pick<Eoa7702Config, 'chainId' | 'generationId' | 'binding' | 'policyFactory' | 'tokens'>,
  reads: Eoa7702RegistryReads,
): Promise<{ ok: true; spenderCodeHash: Hex; tokenCodeHash: Hex } | { ok: false; errors: string[] }> {
  try {
    assertEoa7702RegistryInput(entry)
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : 'REGISTRY_INPUT_INVALID'] }
  }
  const errors: string[] = []
  if (entry.chainId !== config.chainId) errors.push('REGISTRY_CHAIN_MISMATCH')
  if (entry.generationId !== config.generationId) errors.push('REGISTRY_GENERATION_MISMATCH')
  if (!isAddressEqual(entry.policy.permit2, config.binding.permit2)) errors.push('REGISTRY_PERMIT2_MISMATCH')
  const token = findAdmittedToken(config.tokens, config.chainId, entry.policy.token)
  if (token === null) errors.push('TOKEN_NOT_ADMITTED')
  if (errors.length > 0 || token === null) return { ok: false, errors }

  const tokenCheck = await verifyAdmittedTokenOnChain(token, reads)
  if (!tokenCheck.ok) errors.push(tokenCheck.code)
  const [factoryCode, ownerCode, spenderCode] = await Promise.all([
    reads.getCode(config.policyFactory.address),
    reads.getCode(entry.owner),
    reads.getCode(entry.spender),
  ])
  if (codeHashOf(factoryCode) !== config.policyFactory.codeHash.toLowerCase()) errors.push('POLICY_FACTORY_CODE_MISMATCH')
  if (classifyEoa7702Code(ownerCode, config.binding.delegateImplementation).kind === 'FOREIGN') errors.push('OWNER_NOT_EOA')
  const spenderCodeHash = codeHashOf(spenderCode)
  if (spenderCodeHash === null) errors.push('SPENDER_NOT_DEPLOYED')
  else if (entry.spenderCodeHash !== undefined && spenderCodeHash !== entry.spenderCodeHash.toLowerCase()) errors.push('SPENDER_CODE_HASH_MISMATCH')
  if (errors.length > 0 || spenderCodeHash === null) return { ok: false, errors }

  const [predicted, state] = await Promise.all([
    reads.predictPolicySpender(config.policyFactory.address, entry.policy, entry.spenderSalt),
    reads.spenderState(entry.spender),
  ])
  if (!isAddressEqual(predicted, entry.spender)) errors.push('SPENDER_PROVENANCE_MISMATCH')
  if (state.policyHash.toLowerCase() !== entry.policyHash.toLowerCase()) errors.push('SPENDER_POLICY_HASH_MISMATCH')
  if (state.revoked) errors.push('SPENDER_REVOKED')
  return errors.length > 0 ? { ok: false, errors } : { ok: true, spenderCodeHash, tokenCodeHash: token.runtimeCodeHash }
}

/** Server-side only: the RPC URL may carry provider credentials. */
export function createEoa7702RegistryReads(client: PublicClient): Eoa7702RegistryReads {
  return {
    getCode: (address) => client.getCode({ address }),
    getStorageAt: (address, slot) => client.getStorageAt({ address, slot }),
    predictPolicySpender: (policyFactory, policy, salt) =>
      client.readContract({ address: policyFactory, abi: level3PolicyFactoryAbi, functionName: 'predictAddress', args: [level3PolicyTuple(policy), salt] }),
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
