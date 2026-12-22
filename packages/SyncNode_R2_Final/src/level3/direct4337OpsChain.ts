import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  encodeDeployData,
  getAddress,
  parseAbi,
  type Abi,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from 'viem'
import { z } from 'zod'
import { controlled4337AccountAbi, controlled4337FactoryAbi, sponsoredPlanPaymasterAbi } from '../sponsored/accounts.js'
import type { Direct4337DeployChain } from './direct4337Deploy.js'
import type { Direct4337ProvisionChain } from './direct4337Provision.js'
import { createDirect4337RegistryReads, level3PolicyFactoryAbi, level3PolicyTuple } from './direct4337Registry.js'

/** Only the constructor is needed to deploy; flat parameter types cover every constructor deployed here. */
const constructorInput = z.object({ name: z.string(), type: z.string().regex(/^[a-z0-9]+(\[\d*\])*$/) })
const artifactSchema = z.object({
  abi: z.array(z.object({ type: z.string(), inputs: z.array(constructorInput).optional() }).passthrough()),
  bytecode: z.object({ object: z.string().regex(/^0x[0-9a-fA-F]+$/) }),
})

export interface ForgeArtifact {
  abi: Abi
  bytecode: Hex
}

/** Reads `out/<Name>.sol/<Name>.json` written by `forge build`; refuses an artifact without creation code. */
export function readForgeArtifact(packageRoot: string, name: string): ForgeArtifact {
  const raw: unknown = JSON.parse(readFileSync(join(packageRoot, 'out', `${name}.sol`, `${name}.json`), 'utf8'))
  const parsed = artifactSchema.safeParse(raw)
  if (!parsed.success || parsed.data.bytecode.object.length <= 2) throw new Error(`FORGE_ARTIFACT_INVALID:${name}`)
  const ctor = parsed.data.abi.find((entry) => entry.type === 'constructor')
  const abi: Abi = [
    {
      type: 'constructor',
      stateMutability: 'nonpayable',
      inputs: (ctor?.inputs ?? []).map((input) => ({ name: input.name, type: input.type })),
    },
  ]
  return { abi, bytecode: `0x${parsed.data.bytecode.object.slice(2)}` }
}

/** EIP-7825 per-transaction gas cap. */
const TX_GAS_CAP = 16_777_216n

/**
 * Node estimates under the Amsterdam rules (Sepolia since 2026-10-06) undershoot contract creation:
 * a SponsoredPlanPaymaster deploy estimated at 6,786,331 used 6,969,931 and ran out of gas at the
 * estimate. Same 130% margin as scripts/forgeDeploy.ts, capped at the per-transaction limit.
 */
export function withGasMargin(estimate: bigint): bigint {
  const padded = (estimate * 13n) / 10n
  return padded > TX_GAS_CAP ? TX_GAS_CAP : padded
}

const implementationPolicyAbi = parseAbi([
  'function entryPoint() view returns (address)',
  'function expectedPaymaster() view returns (address)',
  'function permit2() view returns (address)',
  'function factory() view returns (address)',
])

/**
 * Operator chain access for deployment and provisioning. `wallet` pays gas for the factory deployments,
 * account creation and spender deployment; it never signs anything for a user.
 */
export function createDirect4337OpsChain(args: {
  publicClient: PublicClient
  wallet: WalletClient<Transport, Chain | undefined, Account>
  artifacts: { accountFactory: ForgeArtifact; policyFactory: ForgeArtifact }
}): Direct4337DeployChain & Direct4337ProvisionChain {
  const { publicClient: client, wallet } = args
  const registryReads = createDirect4337RegistryReads(client)

  async function confirm(hash: Hex): Promise<{ contractAddress: Address | null }> {
    const receipt = await client.waitForTransactionReceipt({ hash })
    if (receipt.status !== 'success') throw new Error('OPS_TRANSACTION_REVERTED')
    return { contractAddress: receipt.contractAddress ?? null }
  }
  async function create(artifact: ForgeArtifact, constructorArgs: readonly unknown[]): Promise<Address> {
    const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode, args: constructorArgs })
    const gas = withGasMargin(await client.estimateGas({ account: wallet.account, data }))
    const hash = await wallet.sendTransaction({ data, gas, chain: wallet.chain ?? null })
    const { contractAddress } = await confirm(hash)
    if (contractAddress === null) throw new Error('OPS_NO_CONTRACT_ADDRESS')
    return getAddress(contractAddress)
  }

  return {
    ...registryReads,
    chainId: () => client.getChainId(),
    timestamp: async () => (await client.getBlock()).timestamp,
    getCode: (address) => client.getCode({ address }),
    paymasterInfo: async (paymaster) => {
      const [entryPoint, verifyingSigner] = await Promise.all([
        client.readContract({ address: paymaster, abi: sponsoredPlanPaymasterAbi, functionName: 'entryPoint' }),
        client.readContract({ address: paymaster, abi: sponsoredPlanPaymasterAbi, functionName: 'verifyingSigner' }),
      ])
      return { entryPoint, verifyingSigner }
    },
    factoryImplementation: (factory) =>
      client.readContract({ address: factory, abi: controlled4337FactoryAbi, functionName: 'accountImplementation' }),
    implementationPolicy: async (implementation) => {
      const read = (functionName: 'entryPoint' | 'expectedPaymaster' | 'permit2' | 'factory') =>
        client.readContract({ address: implementation, abi: implementationPolicyAbi, functionName })
      const [entryPoint, expectedPaymaster, permit2, factory] = await Promise.all([
        read('entryPoint'),
        read('expectedPaymaster'),
        read('permit2'),
        read('factory'),
      ])
      return { entryPoint, expectedPaymaster, permit2, factory }
    },
    accountController: (account) =>
      client.readContract({ address: account, abi: controlled4337AccountAbi, functionName: 'controller' }),
    deployAccountFactory: (entryPoint, paymaster, permit2) =>
      create(args.artifacts.accountFactory, [entryPoint, paymaster, permit2]),
    deployPolicyFactory: () => create(args.artifacts.policyFactory, []),
    createAccount: async (factory, controller) => {
      const request = { address: factory, abi: controlled4337FactoryAbi, functionName: 'createAccount', args: [controller, 0n] } as const
      const gas = withGasMargin(await client.estimateContractGas({ ...request, account: wallet.account }))
      await confirm(await wallet.writeContract({ ...request, gas, chain: wallet.chain ?? null }))
    },
    deploySpender: async (policyFactory, policy, salt) => {
      const request = {
        address: policyFactory,
        abi: level3PolicyFactoryAbi,
        functionName: 'deploy',
        args: [level3PolicyTuple(policy), salt],
      } as const
      const gas = withGasMargin(await client.estimateContractGas({ ...request, account: wallet.account }))
      await confirm(await wallet.writeContract({ ...request, gas, chain: wallet.chain ?? null }))
    },
  }
}
