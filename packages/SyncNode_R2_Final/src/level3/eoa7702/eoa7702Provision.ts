import { getAddress, isAddressEqual, keccak256, parseAbi, type Address, type Hex, type PublicClient, type WalletClient } from 'viem'
import { level3PolicyFactoryAbi, level3PolicyTuple } from '../direct4337Registry.js'
import { hashLevel3PolicyStruct, type Level3Policy } from '../policy.js'
import { classifyEoa7702Code } from './ambireAccount7702.js'
import type { Eoa7702Config } from './eoa7702Config.js'
import {
  checkEoa7702DeployFees,
  deriveEoa7702Policy,
  verifyEoa7702FixedDeployment,
  type Eoa7702DeployFees,
  type Eoa7702FixedDeployment,
} from './eoa7702DeployPlan.js'
import {
  createEoa7702RegistryReads,
  verifyEoa7702RegistryEntry,
  type Eoa7702RegistryEntry,
  type Eoa7702RegistryInput,
  type Eoa7702RegistryReads,
  type PostgresEoa7702Registry,
} from './eoa7702Registry.js'
import { level3PolicySpenderDomainSeparator, verifyLevel3PolicySpenderCode } from './policySpenderLayout.js'
import { assertEoa7702TokenAdmitted } from './tokenAdmission.js'

export interface Eoa7702ProvisionChain extends Eoa7702RegistryReads {
  chainId(): Promise<number>
  timestamp(): Promise<bigint>
  baseFeePerGas(): Promise<bigint>
  balanceOf(address: Address): Promise<bigint>
  estimateSpenderDeploy(policyFactory: Address, policy: Level3Policy, salt: Hex, from: Address): Promise<bigint>
  /** `policyFactory.deploy(policy, salt)` from `from` with exactly these fees; waits for the receipt. */
  deploySpender(policyFactory: Address, policy: Level3Policy, salt: Hex, from: Address, fees: Eoa7702DeployFees): Promise<void>
  /** `policy()` of a deployed spender, in the factory's tuple shape. */
  spenderPolicy(spender: Address): Promise<Level3PolicyTuple>
  spenderDomainSeparator(spender: Address): Promise<Hex>
}

export type Level3PolicyTuple = ReturnType<typeof level3PolicyTuple>

function codeHashOf(code: Hex | undefined): Hex | null {
  return code === undefined || code === '0x' ? null : keccak256(code)
}

function samePolicyTuple(left: Level3PolicyTuple, right: Level3PolicyTuple): boolean {
  return (
    isAddressEqual(left.owner, right.owner) &&
    isAddressEqual(left.token, right.token) &&
    isAddressEqual(left.permit2, right.permit2) &&
    isAddressEqual(left.treasury, right.treasury) &&
    isAddressEqual(left.operator, right.operator) &&
    isAddressEqual(left.guardian, right.guardian) &&
    left.maxPerOperation === right.maxPerOperation &&
    left.maxPerDay === right.maxPerDay &&
    left.lifetimeBudget === right.lifetimeBudget &&
    left.expiration === right.expiration &&
    left.mode === right.mode &&
    left.permittedOperations.toLowerCase() === right.permittedOperations.toLowerCase() &&
    left.version === right.version
  )
}

/**
 * Read back a deployed spender before its codehash is pinned: the full `policy()`, POLICY_HASH, the
 * domain separator bound to its address, and its runtime against the compiled layout (length, the
 * expected value at every immutable offset, the template hash with exactly those offsets zeroed).
 */
async function readBackSpender(args: {
  chain: Eoa7702ProvisionChain
  chainId: number
  spender: Address
  policy: Level3Policy
  policyHash: Hex
  requireInactive: boolean
}): Promise<{ errors: string[]; codeHash: Hex | null; templateHash: Hex | null }> {
  const { chain, spender } = args
  const [policy, domain, state, code] = await Promise.all([
    chain.spenderPolicy(spender),
    chain.spenderDomainSeparator(spender),
    chain.spenderState(spender),
    chain.getCode(spender),
  ])
  const errors: string[] = []
  if (!samePolicyTuple(policy, level3PolicyTuple(args.policy))) errors.push('SPENDER_POLICY_READBACK_MISMATCH')
  if (state.policyHash.toLowerCase() !== args.policyHash.toLowerCase()) errors.push('SPENDER_POLICY_HASH_MISMATCH')
  if (domain.toLowerCase() !== level3PolicySpenderDomainSeparator(args.chainId, spender).toLowerCase()) errors.push('SPENDER_DOMAIN_MISMATCH')
  if (args.requireInactive && state.activated) errors.push('SPENDER_ALREADY_ACTIVATED')
  if (state.revoked) errors.push('SPENDER_REVOKED')
  const layout = verifyLevel3PolicySpenderCode(code, { policyHash: args.policyHash, chainId: args.chainId, spender })
  if (!layout.ok) errors.push(...layout.errors)
  return { errors, codeHash: codeHashOf(code), templateHash: layout.ok ? layout.templateHash : null }
}

/** Every pinned contract of the config still has its pinned runtime code, and the Policy token is admitted. */
export async function verifyEoa7702Generation(
  config: Eoa7702Config,
  chain: Pick<Eoa7702ProvisionChain, 'chainId' | 'getCode' | 'getStorageAt'>,
): Promise<string[]> {
  const errors: string[] = []
  if ((await chain.chainId()) !== config.chainId) errors.push('CHAIN_MISMATCH')
  const pins: [string, Address, Hex][] = [
    ['ENTRYPOINT', config.binding.entryPoint, config.codeHashes.entryPoint],
    ['PAYMASTER', config.binding.paymaster, config.codeHashes.paymaster],
    ['PERMIT2', config.binding.permit2, config.codeHashes.permit2],
    ['POLICY_FACTORY', config.policyFactory.address, config.policyFactory.codeHash],
    ['DELEGATE', config.binding.delegateImplementation, config.binding.delegateCodeHash],
  ]
  for (const [name, address, pinned] of pins) {
    if (codeHashOf(await chain.getCode(address)) !== pinned.toLowerCase()) errors.push(`${name}_CODE_MISMATCH`)
  }
  try {
    await assertEoa7702TokenAdmitted({ tokens: config.tokens, chainId: config.chainId, token: config.policyTemplate.token, reads: chain })
  } catch (error) {
    errors.push(error instanceof Error ? error.message : 'TOKEN_NOT_ADMITTED')
  }
  return errors
}

export type Eoa7702ProvisionResult =
  | { status: 'UNCHANGED' | 'PINNED' | 'PROVISIONED'; entry: Eoa7702RegistryEntry; deployedSpender: boolean }
  | { status: 'CHECKED'; spender: Address; wouldDeploy: boolean; wouldPin: Hex | null; gasEstimate: bigint | null }

/**
 * Deploys (if missing) and registers the owner = EOA PolicySpender of a fixed deployment preview.
 * The Policy, hash, salt and predicted spender are recomputed and must equal the fixed values; the
 * deploy is sent only with `broadcast` and only within the fixed fee ceiling (gas limit, max fee,
 * priority fee, total cost), never with an adjusted gas limit. Without `broadcast` every check runs
 * and nothing is sent or registered. Re-runnable: a registered entry is re-verified and returned
 * unchanged; nothing that disagrees with the chain or a registered row is overwritten. A row
 * registered before codehash pinning is read back in full and then pinned (only with `broadcast`).
 */
export async function provisionEoa7702Owner(args: {
  config: Eoa7702Config
  configHash: Hex
  fixed: Eoa7702FixedDeployment
  owner: Address
  broadcast: boolean
  registry: Pick<PostgresEoa7702Registry, 'find' | 'register' | 'pinSpenderCodeHash'>
  chain: Eoa7702ProvisionChain
  log: (event: Record<string, unknown>) => void
}): Promise<Eoa7702ProvisionResult> {
  const { config, chain, fixed } = args
  const owner = getAddress(args.owner)
  const generationErrors = await verifyEoa7702Generation(config, chain)
  if (generationErrors.length > 0) throw new Error(`GENERATION_UNVERIFIED:${generationErrors.join(',')}`)
  if (classifyEoa7702Code(await chain.getCode(owner), config.binding.delegateImplementation).kind === 'FOREIGN')
    throw new Error('OWNER_NOT_EOA')

  const template = config.policyTemplate
  const registered = await args.registry.find(config.chainId, owner)
  if (registered !== null && registered.policyVersion === template.version) {
    const check = await verifyEoa7702RegistryEntry(registered, config, chain)
    if (!check.ok) throw new Error(`REGISTERED_ENTRY_UNVERIFIED:${check.errors.join(',')}`)
    if (registered.spenderCodeHash !== undefined) {
      args.log({ event: 'level3-eoa7702-provision-unchanged', owner, spender: registered.spender })
      return { status: 'UNCHANGED', entry: registered, deployedSpender: false }
    }
    const readback = await readBackSpender({
      chain,
      chainId: config.chainId,
      spender: registered.spender,
      policy: registered.policy,
      policyHash: registered.policyHash,
      requireInactive: false,
    })
    args.log({ event: 'level3-eoa7702-spender-readback', owner, spender: registered.spender, policyHash: registered.policyHash, ...readback })
    if (readback.errors.length > 0 || readback.codeHash === null) throw new Error(`REGISTERED_ENTRY_UNVERIFIED:${readback.errors.join(',')}`)
    if (!args.broadcast) {
      args.log({ event: 'level3-eoa7702-provision-checked', owner, spender: registered.spender, wouldDeploy: false, wouldPin: readback.codeHash })
      return { status: 'CHECKED', spender: registered.spender, wouldDeploy: false, wouldPin: readback.codeHash, gasEstimate: null }
    }
    const pinned = await args.registry.pinSpenderCodeHash(registered, readback.codeHash)
    args.log({ event: 'level3-eoa7702-spender-code-pinned', owner, spender: pinned.spender, codeHash: readback.codeHash })
    return { status: 'PINNED', entry: pinned, deployedSpender: false }
  }
  if (registered !== null && registered.policyVersion > template.version) throw new Error('REGISTERED_VERSION_NEWER_THAN_TEMPLATE')

  const fixedErrors = verifyEoa7702FixedDeployment({ fixed, config, configHash: args.configHash, owner, now: await chain.timestamp() })
  if (fixedErrors.length > 0) throw new Error(`FIXED_DEPLOYMENT_REFUSED:${fixedErrors.join(',')}`)
  const policy = deriveEoa7702Policy(config, owner, fixed.policy.expiration)
  const spenderSalt = fixed.salt
  const spender = await chain.predictPolicySpender(config.policyFactory.address, policy, spenderSalt)
  if (spender !== getAddress(fixed.spender)) throw new Error('FIXED_DEPLOYMENT_REFUSED:FIXED_SPENDER_MISMATCH')
  const needsDeploy = codeHashOf(await chain.getCode(spender)) === null
  let gasEstimate: bigint | null = null
  if (needsDeploy) {
    gasEstimate = await chain.estimateSpenderDeploy(config.policyFactory.address, policy, spenderSalt, fixed.deployer)
    const feeErrors = checkEoa7702DeployFees({
      estimate: gasEstimate,
      baseFeePerGas: await chain.baseFeePerGas(),
      balance: await chain.balanceOf(fixed.deployer),
      fees: fixed.fees,
    })
    if (feeErrors.length > 0) throw new Error(`DEPLOY_FEES_REFUSED:${feeErrors.join(',')}`)
  }
  if (!args.broadcast) {
    args.log({ event: 'level3-eoa7702-provision-checked', owner, spender, wouldDeploy: needsDeploy, wouldPin: null, gasEstimate: gasEstimate?.toString() ?? null })
    return { status: 'CHECKED', spender, wouldDeploy: needsDeploy, wouldPin: null, gasEstimate }
  }
  if (needsDeploy) await chain.deploySpender(config.policyFactory.address, policy, spenderSalt, fixed.deployer, fixed.fees)
  const policyHash = hashLevel3PolicyStruct(policy)
  const readback = await readBackSpender({ chain, chainId: config.chainId, spender, policy, policyHash, requireInactive: true })
  args.log({ event: 'level3-eoa7702-spender-readback', owner, spender, policyHash, ...readback })
  if (readback.errors.length > 0 || readback.codeHash === null) throw new Error(`PROVISION_UNVERIFIED:${readback.errors.join(',')}`)
  const input: Eoa7702RegistryInput = {
    chainId: config.chainId,
    owner,
    generationId: config.generationId,
    policyVersion: template.version,
    policy,
    policyHash,
    spender,
    spenderSalt,
    spenderCodeHash: readback.codeHash,
  }
  const check = await verifyEoa7702RegistryEntry(input, config, chain)
  if (!check.ok) throw new Error(`PROVISION_UNVERIFIED:${check.errors.join(',')}`)
  const entry = await args.registry.register(input)
  args.log({ event: 'level3-eoa7702-provisioned', owner, spender, deployedSpender: needsDeploy })
  return { status: 'PROVISIONED', entry, deployedSpender: needsDeploy }
}

/**
 * Server/ops side only: the RPC URL may carry credentials and the wallet holds the deployer key.
 * The deploy refuses while the deployer has a pending transaction (an earlier send whose outcome is
 * unknown must be resolved from its receipt, never re-broadcast) and logs the hash before waiting.
 */
export function createEoa7702OpsChain(client: PublicClient, wallet: WalletClient, log: (event: Record<string, unknown>) => void = () => {}): Eoa7702ProvisionChain {
  return {
    ...createEoa7702RegistryReads(client),
    chainId: () => client.getChainId(),
    timestamp: async () => (await client.getBlock({ blockTag: 'latest' })).timestamp,
    baseFeePerGas: async () => {
      const fee = (await client.getBlock({ blockTag: 'latest' })).baseFeePerGas
      if (fee === null) throw new Error('NO_BASE_FEE')
      return fee
    },
    balanceOf: (address) => client.getBalance({ address }),
    estimateSpenderDeploy: (policyFactory, policy, salt, from) =>
      client.estimateContractGas({ address: policyFactory, abi: level3PolicyFactoryAbi, functionName: 'deploy', args: [level3PolicyTuple(policy), salt], account: from }),
    async deploySpender(policyFactory, policy, salt, from, fees) {
      const account = wallet.account
      if (account === undefined) throw new Error('DEPLOYER_ACCOUNT_REQUIRED')
      if (getAddress(account.address) !== getAddress(from)) throw new Error('DEPLOYER_MISMATCH')
      const [latestNonce, pendingNonce] = await Promise.all([
        client.getTransactionCount({ address: from, blockTag: 'latest' }),
        client.getTransactionCount({ address: from, blockTag: 'pending' }),
      ])
      if (pendingNonce !== latestNonce) throw new Error('DEPLOYER_HAS_PENDING_TRANSACTION')
      const hash = await wallet.writeContract({
        address: policyFactory,
        abi: level3PolicyFactoryAbi,
        functionName: 'deploy',
        args: [level3PolicyTuple(policy), salt],
        account,
        chain: client.chain ?? null,
        type: 'eip1559',
        gas: fees.gasLimit,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
        nonce: latestNonce,
      })
      log({ event: 'level3-eoa7702-spender-deploy-sent', hash, nonce: latestNonce })
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 600_000 })
      log({
        event: 'level3-eoa7702-spender-deploy-receipt',
        hash,
        status: receipt.status,
        blockNumber: receipt.blockNumber.toString(),
        gasUsed: receipt.gasUsed.toString(),
        effectiveGasPrice: receipt.effectiveGasPrice.toString(),
        feeWei: (receipt.gasUsed * receipt.effectiveGasPrice).toString(),
      })
      if (receipt.status !== 'success') throw new Error('SPENDER_DEPLOY_REVERTED')
    },
    async spenderPolicy(spender) {
      const [owner, token, permit2, treasury, operator, guardian, maxPerOperation, maxPerDay, lifetimeBudget, expiration, mode, permittedOperations, version] =
        await client.readContract({ address: spender, abi: spenderReadbackAbi, functionName: 'policy' })
      return { owner, token, permit2, treasury, operator, guardian, maxPerOperation, maxPerDay, lifetimeBudget, expiration, mode, permittedOperations, version }
    },
    spenderDomainSeparator: (spender) => client.readContract({ address: spender, abi: spenderReadbackAbi, functionName: 'DOMAIN_SEPARATOR' }),
  }
}

const spenderReadbackAbi = parseAbi([
  'function policy() view returns (address owner, address token, address permit2, address treasury, address operator, address guardian, uint256 maxPerOperation, uint256 maxPerDay, uint256 lifetimeBudget, uint48 expiration, uint8 mode, bytes32 permittedOperations, uint256 version)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
])
