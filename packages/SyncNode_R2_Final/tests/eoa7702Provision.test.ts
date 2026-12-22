import { readFileSync } from 'node:fs'
import { getAddress, keccak256, numberToHex, type Address, type Hex } from 'viem'
import { describe, expect, it } from 'vitest'
import { delegationDesignator } from '../src/level3/eoa7702/ambireAccount7702.js'
import type { Eoa7702Config } from '../src/level3/eoa7702/eoa7702Config.js'
import { buildEoa7702FixedDeployment, type Eoa7702DeployFees, type Eoa7702FixedDeployment } from '../src/level3/eoa7702/eoa7702DeployPlan.js'
import { level3PolicyTuple } from '../src/level3/direct4337Registry.js'
import { provisionEoa7702Owner, type Eoa7702ProvisionChain, type Level3PolicyTuple } from '../src/level3/eoa7702/eoa7702Provision.js'
import { eoa7702SpenderSalt, type Eoa7702RegistryEntry, type Eoa7702RegistryInput } from '../src/level3/eoa7702/eoa7702Registry.js'
import {
  LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS,
  level3PolicySpenderDomainSeparator,
} from '../src/level3/eoa7702/policySpenderLayout.js'
import { hashLevel3PolicyStruct, type Level3Policy } from '../src/level3/policy.js'
import { OWNER, SEPOLIA, TOKEN, eoa7702Terms } from './eoa7702Fixtures.js'

const RUNTIME = `0x${readFileSync(new URL('./fixtures/level3PolicySpender.v2.runtime.hex', import.meta.url), 'utf8').trim().replace(/^0x/, '')}` as Hex

function writeAt(code: Hex, offset: number, word: Hex): Hex {
  const body = code.slice(2)
  const hex = word.slice(2)
  return `0x${body.slice(0, offset * 2)}${hex}${body.slice(offset * 2 + hex.length)}`
}

/** The compiled spender runtime with this deployment's immutables written at the compiler's offsets. */
function spenderRuntime(policy: Level3Policy, spender: Address): Hex {
  const values = {
    POLICY_HASH: hashLevel3PolicyStruct(policy),
    _CACHED_CHAIN_ID: numberToHex(SEPOLIA, { size: 32 }),
    _CACHED_DOMAIN_SEPARATOR: level3PolicySpenderDomainSeparator(SEPOLIA, spender),
  }
  let code = RUNTIME
  for (const [name, offsets] of Object.entries(LEVEL3_POLICY_SPENDER_IMMUTABLE_OFFSETS)) {
    for (const offset of offsets) code = writeAt(code, offset, values[name as keyof typeof values])
  }
  return code
}

const flipByte100 = (code: Hex): Hex => writeAt(code, 100, code.slice(202, 204) === '00' ? '0x01' : '0x00')

const NOW = 1_800_000_000n
const ESTIMATE = 13_459_760n
const CONFIG_HASH = keccak256('0x01')
const DEPLOYER = getAddress('0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7')
const FACTORY = getAddress('0x320699C41b8e9a03579D2E51B2768549797a87F4')
const SPENDER = getAddress('0x7777777777777777777777777777777777777777')
const METAMASK_DELEGATOR = getAddress('0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B')
const CODE: Record<string, Hex> = {
  entryPoint: '0x60010101',
  paymaster: '0x60020202',
  permit2: '0x60030303',
  factory: '0x60040404',
  delegate: '0x60050505',
  token: '0x60060606',
}
const REFERENCE_SPENDER = getAddress('0x6666666666666666666666666666666666666666')
const binding = eoa7702Terms().binding

function config(overrides: Partial<Eoa7702Config> = {}): Eoa7702Config {
  return {
    chainId: SEPOLIA,
    generationId: 'l3-eoa7702-sepolia-2026-10-20',
    policyId: 'level3-eoa7702-sepolia',
    binding: { ...binding, delegateCodeHash: keccak256(CODE.delegate as Hex) },
    codeHashes: { entryPoint: keccak256(CODE.entryPoint as Hex), paymaster: keccak256(CODE.paymaster as Hex), permit2: keccak256(CODE.permit2 as Hex) },
    policyFactory: { address: FACTORY, codeHash: keccak256(CODE.factory as Hex) },
    tokens: [
      {
        chainId: SEPOLIA,
        address: TOKEN,
        runtimeCodeHash: keccak256(CODE.token as Hex),
        approveSemantics: 'REVERTS_ON_FAILURE',
        admissionEvidence: 'test/level3/Eoa7702TokenAdmission.t.sol',
        reviewedAt: '2026-10-20',
        proxy: null,
      },
    ],
    policyTemplate: {
      version: 1,
      token: TOKEN,
      treasury: getAddress('0x428Fe41249298851dA9af51F9A54DD863Fd4731b'),
      operator: getAddress('0x979e3c91D6e9B03BDD8bD269C5FD5af4E3535af6'),
      guardian: getAddress('0xD480a5516FFfB9D4B8edbbd66765D57fDE9ddce7'),
      maxPerOperation: 1_000_000n,
      maxPerDay: 2_000_000n,
      lifetimeBudget: 5_000_000n,
      policyTtlSeconds: 2_592_000,
      permittedOperations: `0x${'00'.repeat(32)}`,
    },
    issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
    ...overrides,
  }
}

class FakeChain implements Eoa7702ProvisionChain {
  code = new Map<string, Hex>([
    [binding.entryPoint.toLowerCase(), CODE.entryPoint as Hex],
    [binding.paymaster.toLowerCase(), CODE.paymaster as Hex],
    [binding.permit2.toLowerCase(), CODE.permit2 as Hex],
    [FACTORY.toLowerCase(), CODE.factory as Hex],
    [binding.delegateImplementation.toLowerCase(), CODE.delegate as Hex],
    [TOKEN.toLowerCase(), CODE.token as Hex],
  ])
  deployed: Level3Policy[] = []
  sentFees: Eoa7702DeployFees[] = []
  policies = new Map<string, Level3Policy>()
  predicted = new Map<number, Address>()
  activated = new Set<string>()
  /** Applied to the runtime a deploy installs. */
  tamper: (code: Hex) => Hex = (code) => code
  readPolicy: (policy: Level3Policy) => Level3PolicyTuple = level3PolicyTuple
  domain: ((spender: Address) => Hex) | undefined
  chain = SEPOLIA
  now = NOW
  baseFee = 15n
  balance = 10n ** 17n
  estimate = ESTIMATE
  install(spender: Address, policy: Level3Policy) {
    this.policies.set(spender.toLowerCase(), policy)
    this.code.set(spender.toLowerCase(), this.tamper(spenderRuntime(policy, spender)))
  }
  async chainId() {
    return this.chain
  }
  async timestamp() {
    return this.now
  }
  async baseFeePerGas() {
    return this.baseFee
  }
  async balanceOf() {
    return this.balance
  }
  async estimateSpenderDeploy() {
    return this.estimate
  }
  async getCode(address: Address) {
    return this.code.get(address.toLowerCase())
  }
  async getStorageAt() {
    return undefined
  }
  async predictPolicySpender(_factory: Address, policy: Level3Policy) {
    return this.predicted.get(policy.version) ?? SPENDER
  }
  async spenderState(spender: Address) {
    const policy = this.policies.get(spender.toLowerCase())
    const policyHash: Hex = policy === undefined ? `0x${'00'.repeat(32)}` : hashLevel3PolicyStruct(policy)
    return { policyHash, activated: this.activated.has(spender.toLowerCase()), revoked: false }
  }
  async spenderPolicy(spender: Address) {
    const policy = this.policies.get(spender.toLowerCase())
    if (policy === undefined) throw new Error('NOT_DEPLOYED')
    return this.readPolicy(policy)
  }
  async spenderDomainSeparator(spender: Address) {
    return this.domain?.(spender) ?? level3PolicySpenderDomainSeparator(SEPOLIA, spender)
  }
  async deploySpender(_factory: Address, policy: Level3Policy, _salt: Hex, _from: Address, fees: Eoa7702DeployFees) {
    this.deployed.push(policy)
    this.sentFees.push(fees)
    this.install(await this.predictPolicySpender(FACTORY, policy), policy)
  }
}

function fixedFor(cfg: Eoa7702Config = config(), overrides: Partial<Eoa7702FixedDeployment> = {}): Eoa7702FixedDeployment {
  return {
    ...buildEoa7702FixedDeployment({
      config: cfg,
      configHash: CONFIG_HASH,
      owner: OWNER,
      deployer: DEPLOYER,
      previewBlock: { number: 1n, timestamp: NOW - 60n },
      spender: SPENDER,
      gasEstimate: ESTIMATE,
      maxFeePerGas: 2_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
    }),
    ...overrides,
  }
}

function provision(chain: FakeChain, registry: MemoryRegistry, options: { cfg?: Eoa7702Config; fixed?: Eoa7702FixedDeployment; broadcast?: boolean } = {}) {
  const cfg = options.cfg ?? config()
  return provisionEoa7702Owner({
    config: cfg,
    configHash: CONFIG_HASH,
    fixed: options.fixed ?? fixedFor(cfg),
    owner: OWNER,
    broadcast: options.broadcast ?? true,
    registry,
    chain,
    log,
  })
}

class MemoryRegistry {
  rows: Eoa7702RegistryEntry[] = []
  async find(chainId: number, owner: Address) {
    return this.rows.find((row) => row.chainId === chainId && row.owner === owner && row.status === 'ACTIVE') ?? null
  }
  async register(entry: Eoa7702RegistryInput) {
    const row: Eoa7702RegistryEntry = { ...entry, status: 'ACTIVE' }
    this.rows.push(row)
    return row
  }
  async pinSpenderCodeHash(entry: Eoa7702RegistryEntry, codeHash: Hex) {
    const index = this.rows.findIndex((row) => row.spender === entry.spender && row.spenderCodeHash === undefined)
    if (index < 0) throw new Error('REGISTRY_CONFLICT')
    const pinned: Eoa7702RegistryEntry = { ...this.rows[index]!, spenderCodeHash: codeHash }
    this.rows[index] = pinned
    return pinned
  }
}

const log = () => {}

describe('provisionEoa7702Owner', () => {
  it('should deploy the fixed owner = EOA PolicySpender once with exactly the pinned fees and register it', async () => {
    const chain = new FakeChain()
    const registry = new MemoryRegistry()
    const fixed = fixedFor()
    const result = await provision(chain, registry, { fixed })
    expect(result.status).toBe('PROVISIONED')
    if (result.status !== 'PROVISIONED') return
    expect(result.deployedSpender).toBe(true)
    expect(result.entry.policy).toEqual(fixed.policy)
    expect(result.entry.policyHash).toBe(fixed.policyHash)
    expect(result.entry.spender).toBe(SPENDER)
    expect(result.entry.spenderCodeHash).toBe(keccak256(spenderRuntime(fixed.policy, SPENDER)))
    expect(chain.deployed).toEqual([fixed.policy])
    expect(chain.sentFees).toEqual([fixed.fees])
    expect(fixed.fees).toEqual({ gasLimit: 16_777_216n, maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n, maxCostWei: 33_554_432_000_000_000n })
  })

  it('should run every check but send and register nothing without broadcast', async () => {
    const chain = new FakeChain()
    const registry = new MemoryRegistry()
    const result = await provision(chain, registry, { broadcast: false })
    expect(result).toEqual({ status: 'CHECKED', spender: SPENDER, wouldDeploy: true, wouldPin: null, gasEstimate: ESTIMATE })
    expect(chain.deployed).toHaveLength(0)
    expect(registry.rows).toHaveLength(0)
  })

  it('should only re-verify on a re-run', async () => {
    const chain = new FakeChain()
    const registry = new MemoryRegistry()
    await provision(chain, registry)
    const again = await provision(chain, registry)
    expect(again.status).toBe('UNCHANGED')
    expect(chain.deployed).toHaveLength(1)
  })

  it('should accept an owner already delegated to the configured implementation', async () => {
    const chain = new FakeChain()
    chain.code.set(OWNER.toLowerCase(), delegationDesignator(binding.delegateImplementation))
    const result = await provision(chain, new MemoryRegistry())
    expect(result.status).toBe('PROVISIONED')
  })

  it.each<[string, (chain: FakeChain) => void, string]>([
    ['the estimate grew past the pinned limit margin', (c) => { c.estimate = 14_000_000n }, 'DEPLOY_GAS_ESTIMATE_OVER_LIMIT'],
    ['the base fee plus priority fee exceeds the max fee', (c) => { c.baseFee = 1_000_000_001n }, 'DEPLOY_BASE_FEE_ABOVE_CAP'],
    ['the deployer cannot cover the maximum cost', (c) => { c.balance = 33_554_431_999_999_999n }, 'DEPLOYER_BALANCE_INSUFFICIENT'],
    ['the fixed deployment is past deployBy', (c) => { c.now = NOW + 86_400n }, 'FIXED_DEPLOYMENT_STALE'],
    ['the factory predicts another spender', (c) => { c.predictPolicySpender = async () => getAddress('0x8888888888888888888888888888888888888888') }, 'FIXED_SPENDER_MISMATCH'],
  ])('should refuse before sending when %s', async (_name, mutate, code) => {
    const chain = new FakeChain()
    mutate(chain)
    const registry = new MemoryRegistry()
    await expect(provision(chain, registry)).rejects.toThrow(code)
    expect(chain.deployed).toHaveLength(0)
    expect(registry.rows).toHaveLength(0)
  })

  it.each<[string, Partial<Eoa7702FixedDeployment>, string]>([
    ['a changed expiration', { policy: { ...fixedFor().policy, expiration: fixedFor().policy.expiration + 86_400 } }, 'FIXED_EXPIRATION_MISMATCH'],
    ['a changed limit', { policy: { ...fixedFor().policy, lifetimeBudget: 6_000_000n } }, 'FIXED_POLICY_MISMATCH'],
    ['a changed policy hash', { policyHash: keccak256('0x02') }, 'FIXED_POLICY_HASH_MISMATCH'],
    ['another owner', { owner: getAddress('0x9999999999999999999999999999999999999999') }, 'FIXED_OWNER_MISMATCH'],
    ['another config file', { configHash: keccak256('0x03') }, 'FIXED_CONFIG_CHANGED'],
    ['a raised max fee', { fees: { ...fixedFor().fees, maxFeePerGas: 3_000_000_000n, maxCostWei: 16_777_216n * 3_000_000_000n } }, 'DEPLOY_MAX_FEE_ABOVE_CAP'],
    ['a gas limit above the per-transaction cap', { fees: { ...fixedFor().fees, gasLimit: 16_777_217n, maxCostWei: 16_777_217n * 2_000_000_000n } }, 'DEPLOY_GAS_LIMIT_ABOVE_CAP'],
  ])('should refuse a fixed deployment with %s', async (_name, change, code) => {
    const chain = new FakeChain()
    await expect(provision(chain, new MemoryRegistry(), { fixed: fixedFor(config(), change) })).rejects.toThrow(code)
    expect(chain.deployed).toHaveLength(0)
  })

  it.each<[string, (chain: FakeChain) => void, Partial<Eoa7702Config>, string]>([
    ['an owner that is a contract', (c) => c.code.set(OWNER.toLowerCase(), '0x6080604052'), {}, 'OWNER_NOT_EOA'],
    ['an owner delegated elsewhere', (c) => c.code.set(OWNER.toLowerCase(), delegationDesignator(METAMASK_DELEGATOR)), {}, 'OWNER_NOT_EOA'],
    ['a token that is not admitted', () => {}, { tokens: [] }, 'TOKEN_NOT_ADMITTED'],
    ['a token whose code changed', (c) => c.code.set(TOKEN.toLowerCase(), '0x60'), {}, 'TOKEN_CODE_MISMATCH'],
    ['a delegate implementation with other code', (c) => c.code.set(binding.delegateImplementation.toLowerCase(), '0x60'), {}, 'DELEGATE_CODE_MISMATCH'],
    ['a paymaster with other code', (c) => c.code.set(binding.paymaster.toLowerCase(), '0x60'), {}, 'PAYMASTER_CODE_MISMATCH'],
    ['another chain', (c) => { c.chain = 1 }, {}, 'CHAIN_MISMATCH'],
  ])('should refuse %s before deploying anything', async (_name, mutate, change, code) => {
    const chain = new FakeChain()
    mutate(chain)
    await expect(provision(chain, new MemoryRegistry(), { cfg: config(change) })).rejects.toThrow(code)
    expect(chain.deployed).toHaveLength(0)
  })

  it('should refuse a registered entry that no longer verifies instead of overwriting it', async () => {
    const chain = new FakeChain()
    const registry = new MemoryRegistry()
    await provision(chain, registry)
    chain.code.delete(SPENDER.toLowerCase())
    await expect(provision(chain, registry)).rejects.toThrow('REGISTERED_ENTRY_UNVERIFIED')
    expect(registry.rows).toHaveLength(1)
  })

  it('should refuse a pinned entry whose runtime code changed', async () => {
    const chain = new FakeChain()
    const registry = new MemoryRegistry()
    await provision(chain, registry)
    chain.code.set(SPENDER.toLowerCase(), flipByte100(chain.code.get(SPENDER.toLowerCase()) ?? '0x'))
    await expect(provision(chain, registry)).rejects.toThrow('REGISTERED_ENTRY_UNVERIFIED:SPENDER_CODE_HASH_MISMATCH')
  })

  it.each<[string, (chain: FakeChain) => void, string]>([
    ['a policy() that differs from the fixed Policy', (c) => { c.readPolicy = (p) => ({ ...level3PolicyTuple(p), lifetimeBudget: p.lifetimeBudget + 1n }) }, 'SPENDER_POLICY_READBACK_MISMATCH'],
    ['a domain separator bound to another address', (c) => { c.domain = () => level3PolicySpenderDomainSeparator(SEPOLIA, REFERENCE_SPENDER) }, 'SPENDER_DOMAIN_MISMATCH'],
    ['a code byte outside the immutables changed', (c) => { c.tamper = flipByte100 }, 'SPENDER_CODE_TEMPLATE_MISMATCH'],
    ['another POLICY_HASH at one compiled offset', (c) => { c.tamper = (code) => writeAt(code, 1526, keccak256('0x01')) }, 'SPENDER_IMMUTABLE_MISMATCH:POLICY_HASH@1526'],
    ['code of another length', (c) => { c.tamper = (code) => `${code}00` }, 'SPENDER_CODE_LENGTH_MISMATCH'],
  ])('should deploy but not register a spender with %s', async (_name, mutate, code) => {
    const chain = new FakeChain()
    mutate(chain)
    const registry = new MemoryRegistry()
    await expect(provision(chain, registry)).rejects.toThrow(`PROVISION_UNVERIFIED:${code}`)
    expect(registry.rows).toHaveLength(0)
  })
})

describe('provisionEoa7702Owner: a later Policy version', () => {
  const v1 = config()
  const v2 = config({ policyTemplate: { ...v1.policyTemplate, version: 2 } })

  function withV1(): { chain: FakeChain; registry: MemoryRegistry } {
    const chain = new FakeChain()
    chain.predicted.set(1, REFERENCE_SPENDER)
    const policy = fixedFor(v1).policy
    chain.install(REFERENCE_SPENDER, policy)
    const registry = new MemoryRegistry()
    registry.rows.push({
      chainId: SEPOLIA,
      owner: OWNER,
      generationId: v1.generationId,
      policyVersion: 1,
      policy,
      policyHash: hashLevel3PolicyStruct(policy),
      spender: REFERENCE_SPENDER,
      spenderSalt: eoa7702SpenderSalt(SEPOLIA, OWNER, 1),
      status: 'ACTIVE',
    })
    return { chain, registry }
  }

  it('should register v2 next to v1 with its own full runtime codehash pinned', async () => {
    const { chain, registry } = withV1()
    const result = await provision(chain, registry, { cfg: v2 })
    expect(result.status).toBe('PROVISIONED')
    if (result.status !== 'PROVISIONED') return
    expect(result.entry.policyVersion).toBe(2)
    expect(result.entry.spender).toBe(SPENDER)
    expect(result.entry.spenderCodeHash).toBe(keccak256(chain.code.get(SPENDER.toLowerCase()) ?? '0x'))
    expect(result.entry.spenderCodeHash).not.toBe(keccak256(chain.code.get(REFERENCE_SPENDER.toLowerCase()) ?? '0x'))
    expect(registry.rows.map((row) => [row.policyVersion, row.status])).toEqual([[1, 'ACTIVE'], [2, 'ACTIVE']])
  })

  it('should deploy but not register v2 whose runtime deviates from the compiled layout', async () => {
    const { chain, registry } = withV1()
    chain.tamper = flipByte100
    await expect(provision(chain, registry, { cfg: v2 })).rejects.toThrow('PROVISION_UNVERIFIED:SPENDER_CODE_TEMPLATE_MISMATCH')
    expect(chain.deployed).toHaveLength(1)
    expect(registry.rows).toHaveLength(1)
  })
})

describe('provisionEoa7702Owner: pinning a row registered before codehash pinning', () => {
  function unpinned(): { chain: FakeChain; registry: MemoryRegistry; policy: Level3Policy } {
    const chain = new FakeChain()
    const policy = fixedFor().policy
    chain.install(SPENDER, policy)
    const registry = new MemoryRegistry()
    registry.rows.push({
      chainId: SEPOLIA,
      owner: OWNER,
      generationId: config().generationId,
      policyVersion: 1,
      policy,
      policyHash: hashLevel3PolicyStruct(policy),
      spender: SPENDER,
      spenderSalt: fixedFor().salt,
      status: 'ACTIVE',
    })
    return { chain, registry, policy }
  }

  it('should report the codehash it would pin without broadcast and write nothing', async () => {
    const { chain, registry, policy } = unpinned()
    const result = await provision(chain, registry, { broadcast: false })
    expect(result).toEqual({ status: 'CHECKED', spender: SPENDER, wouldDeploy: false, wouldPin: keccak256(spenderRuntime(policy, SPENDER)), gasEstimate: null })
    expect(registry.rows[0]?.spenderCodeHash).toBeUndefined()
  })

  it('should pin the full runtime codehash after the readback, then only re-verify', async () => {
    const { chain, registry, policy } = unpinned()
    const result = await provision(chain, registry)
    expect(result.status).toBe('PINNED')
    expect(registry.rows[0]?.spenderCodeHash).toBe(keccak256(spenderRuntime(policy, SPENDER)))
    expect((await provision(chain, registry)).status).toBe('UNCHANGED')
    expect(chain.deployed).toHaveLength(0)
  })

  it('should pin a spender whose Policy is already activated', async () => {
    const { chain, registry } = unpinned()
    chain.activated.add(SPENDER.toLowerCase())
    expect((await provision(chain, registry)).status).toBe('PINNED')
  })

  it.each<[string, (chain: FakeChain) => void, string]>([
    ['runtime that deviates from the compiled layout', (c) => c.code.set(SPENDER.toLowerCase(), flipByte100(c.code.get(SPENDER.toLowerCase()) ?? '0x')), 'SPENDER_CODE_TEMPLATE_MISMATCH'],
    ['a policy() that differs from the registered Policy', (c) => { c.readPolicy = (p) => ({ ...level3PolicyTuple(p), maxPerDay: p.maxPerDay + 1n }) }, 'SPENDER_POLICY_READBACK_MISMATCH'],
  ])('should refuse to pin %s', async (_name, mutate, code) => {
    const { chain, registry } = unpinned()
    mutate(chain)
    await expect(provision(chain, registry)).rejects.toThrow(code)
    expect(registry.rows[0]?.spenderCodeHash).toBeUndefined()
  })
})
