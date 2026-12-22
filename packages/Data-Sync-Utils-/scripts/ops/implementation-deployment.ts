import fs from 'fs';
import path from 'path';
import type { HardhatRuntimeEnvironment } from 'hardhat/types';
import { getAddress, keccak256, parseGwei, zeroAddress, type Address, type Hex } from 'viem';
import { CANONICAL_PERMIT2_ADDRESS } from '../address-config';
import { submitViemWrite } from '../safety/hardhat-write-policy';
import {
  createInitializerStateReader,
  implementationInitializer,
  type ImplementationIdentity,
} from './node-initializer';

/**
 * Node implementations that can be deployed on their own. Approving one, making it
 * the template or upgrading nodes to it are Factory writes; after the governance
 * handoff those only happen through Safe → Timelock, so deployment and approval
 * are deliberately separate steps.
 */
export const NODE_IMPLEMENTATIONS = {
  SyncEngineV2: {
    fullyQualifiedName: 'contracts/logic/SyncEngineV2.sol:SyncEngineV2',
    registryVersion: 2n,
  },
  SyncEngineV3: {
    fullyQualifiedName: 'contracts/logic/SyncEngineV3.sol:SyncEngineV3',
    registryVersion: 3n,
  },
} as const;

export type NodeImplementationName = keyof typeof NODE_IMPLEMENTATIONS;

export function parseNodeImplementationName(raw: string | undefined): NodeImplementationName {
  const name = raw?.trim();
  if (name === 'SyncEngineV2' || name === 'SyncEngineV3') return name;
  throw new Error(
    `IMPLEMENTATION must be SyncEngineV2 or SyncEngineV3 (got ${JSON.stringify(raw ?? '')})`
  );
}

export interface TransactionLimits {
  confirmations: number;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
}

function requirePositiveGwei(raw: string | undefined, name: string): bigint {
  const value = raw?.trim();
  if (!value || !/^\d+(\.\d+)?$/.test(value)) {
    throw new Error(`${name} must be a positive gwei amount`);
  }
  const wei = parseGwei(value);
  if (wei <= 0n) {
    throw new Error(`${name} must be a positive gwei amount`);
  }
  return wei;
}

/** Public networks need the same confirmation count and fee caps as deploy.ts. */
export function transactionLimitsFromEnv(
  networkName: string,
  env: Readonly<Record<string, string | undefined>>
): TransactionLimits {
  if (networkName === 'hardhat' || networkName === 'localhost') {
    return { confirmations: 1 };
  }
  const confirmations = Number(env.CONFIRMATIONS);
  if (!Number.isSafeInteger(confirmations) || confirmations < 1) {
    throw new Error('CONFIRMATIONS must be a positive integer');
  }
  const maxFeePerGas = requirePositiveGwei(env.MAX_FEE_PER_GAS_GWEI, 'MAX_FEE_PER_GAS_GWEI');
  const maxPriorityFeePerGas = requirePositiveGwei(
    env.MAX_PRIORITY_FEE_PER_GAS_GWEI,
    'MAX_PRIORITY_FEE_PER_GAS_GWEI'
  );
  if (maxPriorityFeePerGas > maxFeePerGas) {
    throw new Error('MAX_PRIORITY_FEE_PER_GAS_GWEI must not exceed MAX_FEE_PER_GAS_GWEI');
  }
  return { confirmations, maxFeePerGas, maxPriorityFeePerGas };
}

export function assertFeesWithinCaps(
  current: { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint },
  limits: TransactionLimits
): void {
  if (limits.maxFeePerGas !== undefined && current.maxFeePerGas > limits.maxFeePerGas) {
    throw new Error(
      `Network maxFeePerGas ${current.maxFeePerGas} wei exceeds MAX_FEE_PER_GAS_GWEI cap ${limits.maxFeePerGas} wei`
    );
  }
  if (
    limits.maxPriorityFeePerGas !== undefined &&
    current.maxPriorityFeePerGas > limits.maxPriorityFeePerGas
  ) {
    throw new Error(
      `Network maxPriorityFeePerGas ${current.maxPriorityFeePerGas} wei exceeds ` +
        `MAX_PRIORITY_FEE_PER_GAS_GWEI cap ${limits.maxPriorityFeePerGas} wei`
    );
  }
}

/** The deployed bytecode must identify as the generation that was requested. */
export function assertImplementationIdentity(
  name: NodeImplementationName,
  identity: ImplementationIdentity
): bigint {
  const expected = NODE_IMPLEMENTATIONS[name].registryVersion;
  const { initializedVersion } = implementationInitializer(identity);
  if (initializedVersion !== expected) {
    throw new Error(
      `${name} reports generation ${initializedVersion} ("${identity.versionString}"), expected ${expected}`
    );
  }
  return expected;
}

export interface ImplementationDeploymentEvidence {
  implementation: NodeImplementationName;
  fullyQualifiedName: string;
  chainId: number;
  network: string;
  address: Address;
  deployer: Address;
  constructorArguments: [Address];
  transactionHash: Hex;
  blockNumber: number;
  blockHash: Hex;
  codeHash: Hex;
  versionString: string;
  reinitializerVersion?: string;
  /** Version to pass to Factory approveImplementation. */
  registryVersion: string;
  permit2: Address;
  compiler: { solcLongVersion: string; evmVersion?: string; optimizerRuns?: number };
  capturedAt: string;
}

export function implementationEvidencePath(
  resultsRoot: string,
  networkName: string,
  name: NodeImplementationName,
  now: Date
): string {
  const stamp = now.toISOString().replace(/[:.]/g, '-');
  return path.join(resultsRoot, 'results', 'implementations', `${networkName}-${name}-${stamp}.json`);
}

const permit2Abi = [
  {
    type: 'function',
    name: 'permit2',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
] as const;

export async function deployNodeImplementation(
  hre: HardhatRuntimeEnvironment,
  input: {
    name: NodeImplementationName;
    limits: TransactionLimits;
    resultsRoot: string;
    now?: () => Date;
    onHash?: (hash: Hex) => void;
  }
): Promise<{ evidence: ImplementationDeploymentEvidence; evidencePath: string }> {
  const { fullyQualifiedName } = NODE_IMPLEMENTATIONS[input.name];
  const publicClient = await hre.viem.getPublicClient();
  const [walletClient] = await hre.viem.getWalletClients();
  if (!walletClient?.account) {
    throw new Error(`No deployer account is configured for network ${hre.network.name}`);
  }
  const now = input.now ? input.now() : new Date();
  const evidencePath = implementationEvidencePath(input.resultsRoot, hre.network.name, input.name, now);
  if (fs.existsSync(evidencePath)) {
    throw new Error(`Refusing to overwrite existing evidence file: ${evidencePath}`);
  }
  const { maxFeePerGas, maxPriorityFeePerGas, confirmations } = input.limits;
  if (maxFeePerGas !== undefined || maxPriorityFeePerGas !== undefined) {
    assertFeesWithinCaps(await publicClient.estimateFeesPerGas(), input.limits);
  }

  const artifact = await hre.artifacts.readArtifact(fullyQualifiedName);
  const constructorArguments: [Address] = [zeroAddress];
  const { hash, receipt, context } = await submitViemWrite({
    action: `${input.name} implementation deployment`,
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash: transactionHash }) =>
        publicClient.waitForTransactionReceipt({ hash: transactionHash, confirmations }),
    },
    walletClient,
    submit: account =>
      walletClient.deployContract({
        account,
        abi: artifact.abi,
        bytecode: artifact.bytecode as Hex,
        args: constructorArguments,
        maxFeePerGas,
        maxPriorityFeePerGas,
      }),
    onHash: input.onHash,
  });
  if (receipt.status !== 'success' || !receipt.contractAddress) {
    throw new Error(`${input.name} deployment ${hash} did not create a contract`);
  }

  const address = getAddress(receipt.contractAddress);
  const code = await publicClient.getCode({ address });
  if (!code || code === '0x') {
    throw new Error(`No runtime code at ${address} after deployment ${hash}`);
  }
  const identity = await createInitializerStateReader(hre.ethers.provider).implementationIdentity(address);
  const registryVersion = assertImplementationIdentity(input.name, identity);
  const permit2 = getAddress(
    await publicClient.readContract({ address, abi: permit2Abi, functionName: 'permit2' })
  );
  if (permit2 !== getAddress(CANONICAL_PERMIT2_ADDRESS)) {
    throw new Error(`${input.name} at ${address} uses Permit2 ${permit2}, expected ${CANONICAL_PERMIT2_ADDRESS}`);
  }

  const buildInfo = await hre.artifacts.getBuildInfo(fullyQualifiedName);
  if (!buildInfo) {
    throw new Error(`No build info for ${fullyQualifiedName}; run hardhat compile`);
  }
  const evidence: ImplementationDeploymentEvidence = {
    implementation: input.name,
    fullyQualifiedName,
    chainId: context.chainId,
    network: hre.network.name,
    address,
    deployer: context.signerAddress,
    constructorArguments,
    transactionHash: hash,
    blockNumber: Number(receipt.blockNumber),
    blockHash: receipt.blockHash,
    codeHash: keccak256(code),
    versionString: identity.versionString,
    ...(identity.reinitializerVersion === undefined
      ? {}
      : { reinitializerVersion: identity.reinitializerVersion.toString() }),
    registryVersion: registryVersion.toString(),
    permit2,
    compiler: {
      solcLongVersion: buildInfo.solcLongVersion,
      evmVersion: buildInfo.input.settings.evmVersion,
      optimizerRuns: buildInfo.input.settings.optimizer.runs,
    },
    capturedAt: now.toISOString(),
  };
  fs.mkdirSync(path.dirname(evidencePath), { recursive: true });
  fs.writeFileSync(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, { flag: 'wx' });
  return { evidence, evidencePath };
}
