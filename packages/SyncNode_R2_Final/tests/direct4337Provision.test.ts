import { encodeAbiParameters, getAddress, keccak256, parseAbiParameters, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Direct4337DeploymentConfig } from '../src/level3/direct4337Config.js'
import {
  deployDirect4337Generation,
  parseDirect4337DeployRequest,
  type Direct4337DeployChain,
  type Direct4337DeployRequest,
} from '../src/level3/direct4337Deploy.js'
import {
  direct4337PolicyExpiration,
  provisionDirect4337Controller,
  type Direct4337ProvisionChain,
} from '../src/level3/direct4337Provision.js'
import type {
  Direct4337Registry,
  Direct4337RegistryEntry,
  Direct4337RegistryInput,
} from '../src/level3/direct4337Registry.js'
import { hashLevel3PolicyStruct, type Level3Policy } from '../src/level3/policy.js'
import { controlledAccountRuntimeCode, predictControlledAccount } from '../src/sponsored/accounts.js'
import { ENTRY_POINT_V07 } from '../src/sponsored/plan.js'

const address = (n: number): Address => getAddress(`0x${n.toString(16).padStart(40, '0')}`)
const signer = privateKeyToAccount(`0x${'22'.repeat(32)}`).address
const controller = privateKeyToAccount(`0x${'11'.repeat(32)}`).address
const PAYMASTER = address(3)
const PERMIT2 = address(4)
const TOKEN = address(6)
const NOW = 1_800_000_000n

/** In-memory chain: deployments, account creation and spender deployment really change its state. */
class FakeChain implements Direct4337DeployChain, Direct4337ProvisionChain {
  chain = 11155111
  now = NOW
  codes = new Map<string, Hex>([
    [ENTRY_POINT_V07.toLowerCase(), '0x6001'],
    [PERMIT2.toLowerCase(), '0x6004'],
    [PAYMASTER.toLowerCase(), '0x6003'],
    [TOKEN.toLowerCase(), '0x6006'],
  ])
  paymasterSigner: Address = signer
  implementations = new Map<string, Address>()
  implementationPolicies = new Map<string, { entryPoint: Address; expectedPaymaster: Address; permit2: Address; factory: Address }>()
  controllers = new Map<string, Address>()
  spenders = new Map<string, { policyHash: Hex; activated: boolean; revoked: boolean }>()
  sent: string[] = []
  private next = 0x100

  private fresh(): Address {
    this.next += 1
    return address(this.next)
  }
  chainId = async () => this.chain
  timestamp = async () => this.now
  getCode = async (a: Address) => this.codes.get(a.toLowerCase())
  paymasterInfo = async () => ({ entryPoint: ENTRY_POINT_V07, verifyingSigner: this.paymasterSigner })
  factoryImplementation = async (factory: Address) => {
    const impl = this.implementations.get(factory.toLowerCase())
    if (impl === undefined) throw new Error('no factory')
    return impl
  }
  implementationPolicy = async (impl: Address) => {
    const policy = this.implementationPolicies.get(impl.toLowerCase())
    if (policy === undefined) throw new Error('no implementation')
    return policy
  }
  deployAccountFactory = async (entryPoint: Address, paymaster: Address, permit2: Address) => {
    this.sent.push('deployAccountFactory')
    const factory = this.fresh()
    const impl = this.fresh()
    this.codes.set(factory.toLowerCase(), '0x6101')
    this.codes.set(impl.toLowerCase(), '0x6102')
    this.implementations.set(factory.toLowerCase(), impl)
    this.implementationPolicies.set(impl.toLowerCase(), { entryPoint, expectedPaymaster: paymaster, permit2, factory })
    return factory
  }
  deployPolicyFactory = async () => {
    this.sent.push('deployPolicyFactory')
    const policyFactory = this.fresh()
    this.codes.set(policyFactory.toLowerCase(), '0x6105')
    return policyFactory
  }
  factoryAccountAddress = async (factory: Address, c: Address) =>
    predictControlledAccount({ factory, implementation: await this.factoryImplementation(factory), controller: c })
  createAccount = async (factory: Address, c: Address) => {
    this.sent.push('createAccount')
    const account = await this.factoryAccountAddress(factory, c)
    this.codes.set(account.toLowerCase(), controlledAccountRuntimeCode(await this.factoryImplementation(factory)))
    this.controllers.set(account.toLowerCase(), c)
  }
  accountController = async (account: Address) => {
    const c = this.controllers.get(account.toLowerCase())
    if (c === undefined) throw new Error('no account')
    return c
  }
  predictPolicySpender = async (policyFactory: Address, policy: Level3Policy, salt: Hex) =>
    getAddress(
      `0x${keccak256(
        encodeAbiParameters(parseAbiParameters('address, bytes32, bytes32'), [
          policyFactory,
          hashLevel3PolicyStruct(policy),
          salt,
        ]),
      ).slice(26)}`,
    )
  deploySpender = async (policyFactory: Address, policy: Level3Policy, salt: Hex) => {
    this.sent.push('deploySpender')
    const spender = await this.predictPolicySpender(policyFactory, policy, salt)
    this.codes.set(spender.toLowerCase(), '0x60aa')
    this.spenders.set(spender.toLowerCase(), { policyHash: hashLevel3PolicyStruct(policy), activated: false, revoked: false })
  }
  spenderState = async (spender: Address) => {
    const state = this.spenders.get(spender.toLowerCase())
    if (state === undefined) throw new Error('no spender')
    return state
  }
}

class MemoryRegistry implements Direct4337Registry {
  rows = new Map<string, Direct4337RegistryEntry>()
  private key(chainId: number, c: Address, version: number) {
    return `${chainId}:${c.toLowerCase()}:${version}`
  }
  async register(entry: Direct4337RegistryInput) {
    const key = this.key(entry.chainId, entry.controller, entry.policyVersion)
    const existing = this.rows.get(key)
    if (existing !== undefined && existing.policyHash !== entry.policyHash) throw new Error('REGISTRY_CONFLICT')
    const stored: Direct4337RegistryEntry = existing ?? { ...entry, status: 'ACTIVE' }
    this.rows.set(key, stored)
    return stored
  }
  async find(chainId: number, c: Address) {
    return (
      [...this.rows.values()]
        .filter((row) => row.chainId === chainId && row.controller === c && row.status === 'ACTIVE')
        .sort((a, b) => b.policyVersion - a.policyVersion)[0] ?? null
    )
  }
  async retire() {}
}

function request(overrides: Partial<Direct4337DeployRequest> = {}): Direct4337DeployRequest {
  const parsed = parseDirect4337DeployRequest({
    network: 'anvil-sepolia-fork',
    chainId: 11155111,
    generationId: 'l3-anvil-1',
    paymaster: PAYMASTER,
    paymasterSigner: signer,
    permit2: PERMIT2,
    policyTemplate: {
      version: 1,
      token: TOKEN,
      treasury: address(7),
      operator: address(8),
      guardian: address(9),
      maxPerOperation: '20',
      maxPerDay: '50',
      lifetimeBudget: '100',
      policyTtlSeconds: 30 * 86_400,
      permittedOperations: `0x${'00'.repeat(32)}`,
    },
    tokens: [{ address: TOKEN, category: 'RESET_FIRST', reviewedAt: '2026-10-19' }],
    issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
  })
  if (!parsed.ok) throw new Error(parsed.problems.join(','))
  return { ...parsed.request, ...overrides }
}

const log = vi.fn()
let chain: FakeChain
beforeEach(() => {
  chain = new FakeChain()
  log.mockClear()
})

async function deployed(): Promise<Direct4337DeploymentConfig> {
  return (await deployDirect4337Generation({ request: request(), existing: null, chain, log })).config
}

describe('deployDirect4337Generation', () => {
  it('should deploy the factory pinned to the shared paymaster and the policy factory, and record every live code hash', async () => {
    const { config, deployed: didDeploy } = await deployDirect4337Generation({ request: request(), existing: null, chain, log })
    expect(didDeploy).toBe(true)
    expect(chain.sent).toEqual(['deployAccountFactory', 'deployPolicyFactory'])
    const g = config.generation
    expect(g.paymaster).toBe(PAYMASTER)
    expect(g.entryPointCodeHash).toBe(keccak256('0x6001'))
    expect(g.implementationCodeHash).toBe(keccak256('0x6102'))
    expect(g.policyFactoryCodeHash).toBe(keccak256('0x6105'))
    expect(config.tokens[0]?.runtimeCodeHash).toBe(keccak256('0x6006'))
  })

  it('should only re-verify an identical existing record and send nothing', async () => {
    const existing = await deployed()
    chain.sent = []
    const again = await deployDirect4337Generation({ request: request(), existing, chain, log })
    expect(again).toEqual({ config: existing, deployed: false })
    expect(chain.sent).toEqual([])
  })

  it('should refuse to overwrite an existing record that disagrees with the request or the chain', async () => {
    const existing = await deployed()
    await expect(
      deployDirect4337Generation({ request: request({ generationId: 'l3-anvil-2' }), existing, chain, log }),
    ).rejects.toThrow('EXISTING_RECORD_MISMATCH')
    chain.codes.set(TOKEN.toLowerCase(), '0x6099') // token code changed since review
    await expect(deployDirect4337Generation({ request: request(), existing, chain, log })).rejects.toThrow(
      'EXISTING_RECORD_MISMATCH',
    )
    expect(chain.sent).toEqual(['deployAccountFactory', 'deployPolicyFactory'])
  })

  it('should refuse a wrong chain, a missing or foreign paymaster and a paymaster with another signer', async () => {
    chain.chain = 1
    await expect(deployed()).rejects.toThrow('CHAIN_MISMATCH')
    chain.chain = 11155111
    chain.paymasterSigner = address(77)
    await expect(deployed()).rejects.toThrow('PAYMASTER_SIGNER_MISMATCH')
    chain.paymasterSigner = signer
    chain.codes.delete(PAYMASTER.toLowerCase())
    await expect(deployed()).rejects.toThrow('PAYMASTER_NOT_DEPLOYED')
    expect(chain.sent).toEqual([])
  })

  it('should refuse a deployment whose implementation is not pinned to the shared paymaster', async () => {
    const real = chain.deployAccountFactory
    chain.deployAccountFactory = (entryPoint, _paymaster, permit2) => real(entryPoint, address(55), permit2)
    await expect(deployed()).rejects.toThrow('DEPLOYMENT_UNVERIFIED:ACCOUNT_PAYMASTER_MISMATCH')
  })
})

describe('provisionDirect4337Controller', () => {
  it('should round the policy expiry up to a UTC day so same-day re-runs rebuild the same policy', () => {
    expect(direct4337PolicyExpiration(1_800_000_000n, 30 * 86_400)).toBe(1_802_649_600)
    expect(direct4337PolicyExpiration(1_800_000_001n, 30 * 86_400)).toBe(1_802_649_600)
    expect(direct4337PolicyExpiration(1_802_649_600n - 30n * 86_400n, 30 * 86_400)).toBe(1_802_649_600)
  })

  it('should create the account and spender, verify them and register; a re-run sends nothing', async () => {
    const config = await deployed()
    const registry = new MemoryRegistry()
    chain.sent = []
    const first = await provisionDirect4337Controller({ config, controller, registry, chain, log })
    expect(first.createdAccount).toBe(true)
    expect(first.deployedSpender).toBe(true)
    expect(chain.sent).toEqual(['createAccount', 'deploySpender'])
    expect(first.entry.policy.owner).toBe(first.entry.executionAccount)
    expect(first.entry.policy.permit2).toBe(PERMIT2)
    expect(first.entry.policyHash).toBe(hashLevel3PolicyStruct(first.entry.policy))

    chain.sent = []
    chain.now += 3_600n
    const again = await provisionDirect4337Controller({ config, controller, registry, chain, log })
    expect(again).toEqual({ entry: first.entry, createdAccount: false, deployedSpender: false })
    expect(chain.sent).toEqual([])
  })

  it('should reuse an already deployed account and spender after an interrupted run', async () => {
    const config = await deployed()
    const registry = new MemoryRegistry()
    await provisionDirect4337Controller({ config, controller, registry, chain, log })
    registry.rows.clear() // the earlier run deployed both but never reached the registry write
    chain.sent = []
    const resumed = await provisionDirect4337Controller({ config, controller, registry, chain, log })
    expect(resumed.createdAccount).toBe(false)
    expect(resumed.deployedSpender).toBe(false)
    expect(chain.sent).toEqual([])
    expect(await registry.find(11155111, controller)).toEqual(resumed.entry)
  })

  it('should refuse a registered entry that no longer verifies instead of re-provisioning over it', async () => {
    const config = await deployed()
    const registry = new MemoryRegistry()
    const { entry } = await provisionDirect4337Controller({ config, controller, registry, chain, log })
    chain.spenders.set(entry.spender.toLowerCase(), { policyHash: entry.policyHash, activated: false, revoked: true })
    chain.sent = []
    await expect(provisionDirect4337Controller({ config, controller, registry, chain, log })).rejects.toThrow(
      'REGISTERED_ENTRY_UNVERIFIED:SPENDER_REVOKED',
    )
    expect(chain.sent).toEqual([])
  })

  it('should refuse to provision under a generation that no longer verifies on chain', async () => {
    const config = await deployed()
    chain.codes.set(config.generation.policyFactory.toLowerCase(), '0x60ff')
    await expect(
      provisionDirect4337Controller({ config, controller, registry: new MemoryRegistry(), chain, log }),
    ).rejects.toThrow('GENERATION_UNVERIFIED:POLICY_FACTORY_CODE_MISMATCH')
    expect(chain.sent).toEqual(['deployAccountFactory', 'deployPolicyFactory'])
  })

  it('should refuse when a newer policy version is already registered than the configured template', async () => {
    const config = await deployed()
    const registry = new MemoryRegistry()
    const { entry } = await provisionDirect4337Controller({ config, controller, registry, chain, log })
    // Template is version 1; a version 2 row means someone provisioned with a newer template.
    registry.rows.set(`11155111:${controller.toLowerCase()}:2`, { ...entry, policyVersion: 2 })
    chain.sent = []
    await expect(provisionDirect4337Controller({ config, controller, registry, chain, log })).rejects.toThrow(
      'REGISTERED_VERSION_NEWER_THAN_TEMPLATE',
    )
    expect(chain.sent).toEqual([])
  })
})
