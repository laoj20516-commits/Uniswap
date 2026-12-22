import { getAddress, isAddressEqual, keccak256, type Address, type Hex } from 'viem'
import { ACCOUNT_SALT } from '../sponsored/accounts.js'
import type { Direct4337DeploymentConfig } from './direct4337Config.js'
import { verifyDirect4337Generation, type Direct4337GenerationReads } from './direct4337Deploy.js'
import {
  direct4337SpenderSalt,
  verifyDirect4337RegistryEntry,
  type Direct4337Registry,
  type Direct4337RegistryEntry,
  type Direct4337RegistryInput,
  type Direct4337RegistryReads,
} from './direct4337Registry.js'
import { hashLevel3PolicyStruct, type Level3Policy } from './policy.js'

const DAY = 86_400n

export interface Direct4337ProvisionChain extends Direct4337GenerationReads, Direct4337RegistryReads {
  timestamp(): Promise<bigint>
  /** `factory.createAccount(controller, 0)`; waits for the receipt. */
  createAccount(factory: Address, controller: Address): Promise<void>
  /** `policyFactory.deploy(policy, salt)`; waits for the receipt. */
  deploySpender(policyFactory: Address, policy: Level3Policy, salt: Hex): Promise<void>
}

/** Policy expiry rounded up to the next UTC day, so re-runs on the same day rebuild the same policy and spender. */
export function direct4337PolicyExpiration(now: bigint, ttlSeconds: number): number {
  const target = now + BigInt(ttlSeconds)
  return Number(((target + DAY - 1n) / DAY) * DAY)
}

function deployed(code: Hex | undefined): boolean {
  return code !== undefined && code !== '0x'
}

/**
 * Prepares one controller under the configured generation and registers it. Re-runnable: an existing
 * account / spender is reused, a registered entry is re-verified and returned unchanged, and anything
 * that disagrees with the chain or with a registered row is refused, never overwritten.
 */
export async function provisionDirect4337Controller(args: {
  config: Direct4337DeploymentConfig
  controller: Address
  registry: Direct4337Registry
  chain: Direct4337ProvisionChain
  log: (event: Record<string, unknown>) => void
}): Promise<{ entry: Direct4337RegistryEntry; createdAccount: boolean; deployedSpender: boolean }> {
  const { config, chain } = args
  const g = config.generation
  const controller = getAddress(args.controller)
  const generationErrors = await verifyDirect4337Generation(config, chain)
  if (generationErrors.length > 0) throw new Error(`GENERATION_UNVERIFIED:${generationErrors.join(',')}`)

  const template = config.policyTemplate
  const registered = await args.registry.find(config.chainId, controller)
  if (registered !== null && registered.policyVersion === template.version) {
    const check = await verifyDirect4337RegistryEntry(registered, config, chain)
    if (!check.ok) throw new Error(`REGISTERED_ENTRY_UNVERIFIED:${check.errors.join(',')}`)
    args.log({ event: 'level3-direct4337-provision-unchanged', controller, account: registered.executionAccount })
    return { entry: registered, createdAccount: false, deployedSpender: false }
  }
  if (registered !== null && registered.policyVersion > template.version)
    throw new Error('REGISTERED_VERSION_NEWER_THAN_TEMPLATE')

  const executionAccount = await chain.factoryAccountAddress(g.factory, controller, ACCOUNT_SALT)
  if (isAddressEqual(executionAccount, controller)) throw new Error('ACCOUNT_EQUALS_CONTROLLER')
  let createdAccount = false
  if (!deployed(await chain.getCode(executionAccount))) {
    await chain.createAccount(g.factory, controller)
    createdAccount = true
  }
  const accountCode = await chain.getCode(executionAccount)
  if (!deployed(accountCode) || keccak256(accountCode ?? '0x') !== g.cloneCodeHash)
    throw new Error('ACCOUNT_WRONG_GENERATION')
  if (!isAddressEqual(await chain.accountController(executionAccount), controller))
    throw new Error('ACCOUNT_CONTROLLER_MISMATCH')

  const policy: Level3Policy = {
    owner: executionAccount,
    token: template.token,
    permit2: g.permit2,
    treasury: template.treasury,
    operator: template.operator,
    guardian: template.guardian,
    maxPerOperation: template.maxPerOperation,
    maxPerDay: template.maxPerDay,
    lifetimeBudget: template.lifetimeBudget,
    expiration: direct4337PolicyExpiration(await chain.timestamp(), template.policyTtlSeconds),
    mode: 'STANDING',
    permittedOperations: template.permittedOperations,
    version: template.version,
  }
  const spenderSalt = direct4337SpenderSalt(config.chainId, controller, template.version)
  const spender = await chain.predictPolicySpender(g.policyFactory, policy, spenderSalt)
  let deployedSpender = false
  if (!deployed(await chain.getCode(spender))) {
    await chain.deploySpender(g.policyFactory, policy, spenderSalt)
    deployedSpender = true
  }

  const input: Direct4337RegistryInput = {
    chainId: config.chainId,
    controller,
    executionAccount,
    generationId: g.id,
    policyVersion: template.version,
    policy,
    policyHash: hashLevel3PolicyStruct(policy),
    spender,
    spenderSalt,
  }
  const check = await verifyDirect4337RegistryEntry(input, config, chain)
  if (!check.ok) throw new Error(`PROVISION_UNVERIFIED:${check.errors.join(',')}`)
  const entry = await args.registry.register(input)
  args.log({
    event: 'level3-direct4337-provisioned',
    controller,
    account: executionAccount,
    spender,
    createdAccount,
    deployedSpender,
  })
  return { entry, createdAccount, deployedSpender }
}
