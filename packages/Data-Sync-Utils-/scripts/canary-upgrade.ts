/**
 * Canary (grayscale) upgrade ops for SyncNodeFactory.proxyUpgradeTarget.
 *
 * Does NOT change the global implementationTemplate unless you separately
 * run a fleet upgrade. Flow:
 *   1) status  — show template / override / effective / live impl
 *   2) set     — ADMIN sets proxyUpgradeTarget(node, implementation)
 *   3) upgrade — UPGRADER upgradeSpender(node) using the override, or
 *                upgradeSpenderWithData(node, initializeV2/V3) when the
 *                target's reinitializer has not run on the node yet
 *   4) clear   — ADMIN clears override (address(0))
 */
import { ethers, network } from 'hardhat';
import type { Signer, TransactionResponse } from 'ethers';
import { ZeroAddress, getAddress, isAddress } from 'ethers';
import fs from 'fs';
import path from 'path';
import { assertHardhatSignerWriteAllowed } from './safety/hardhat-write-policy';
import {
  describeCanaryState,
  resolveEffectiveUpgradeTarget,
} from './ops/canary-target';
import {
  assertNoDowngrade,
  createFactoryUpgradeStateReader,
  planNodeUpgrades,
} from './ops/upgrade-direction';
import {
  assertNodesInitialized,
  createInitializerStateReader,
  describeInitializerStep,
  implementationInitializer,
  planNodeInitializers,
} from './ops/node-initializer';

type CanaryAction = 'status' | 'set' | 'clear' | 'upgrade';

const IMPL_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

function requireAction(): CanaryAction {
  const raw = (process.env.CANARY_ACTION ?? 'status').toLowerCase();
  if (
    raw === 'status' ||
    raw === 'set' ||
    raw === 'clear' ||
    raw === 'upgrade'
  ) {
    return raw;
  }
  throw new Error(
    `CANARY_ACTION must be status|set|clear|upgrade (received: ${raw})`
  );
}

function requireNodeAddress(): string {
  const value = process.env.NODE_ADDRESS ?? process.env.CANARY_NODE;
  if (!value || !isAddress(value)) {
    throw new Error('NODE_ADDRESS (or CANARY_NODE) must be a valid address');
  }
  return getAddress(value);
}

type DeploymentArtifact = {
  spenderFactory: string;
  implementation?: string;
  spenders?: string[];
};

function loadDeployment(): DeploymentArtifact {
  const file = path.join(
    process.cwd(),
    'deployments',
    `${network.name}-deployment.json`
  );
  if (!fs.existsSync(file)) {
    throw new Error(`Missing deployment file: ${file}`);
  }
  return JSON.parse(fs.readFileSync(file, 'utf8')) as {
    spenderFactory: string;
    implementation?: string;
    spenders?: string[];
  };
}

export async function selectRoleSigner(
  factoryAddress: string,
  roleName: 'ADMIN_ROLE' | 'UPGRADER_ROLE',
  signers: Signer[]
): Promise<Signer> {
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const role = await factory[roleName]();
  for (const signer of signers) {
    if (await factory.hasRole(role, await signer.getAddress())) {
      return signer;
    }
  }
  throw new Error(`No Hardhat signer has factory ${roleName}`);
}

export async function readImplementation(node: string): Promise<string> {
  const raw = await ethers.provider.getStorage(node, IMPL_SLOT);
  return getAddress(`0x${raw.slice(-40)}`);
}

export async function resolveTargetImplementation(
  deployment: { implementation?: string }
): Promise<string> {
  const fromEnv =
    process.env.CANARY_IMPLEMENTATION ?? process.env.IMPLEMENTATION;
  if (fromEnv) {
    if (!isAddress(fromEnv)) {
      throw new Error('CANARY_IMPLEMENTATION must be a valid address');
    }
    return getAddress(fromEnv);
  }
  if (deployment.implementation && isAddress(deployment.implementation)) {
    return getAddress(deployment.implementation);
  }
  throw new Error(
    'Set CANARY_IMPLEMENTATION or ensure deployments/*.json has implementation'
  );
}

async function printStatus(factoryAddress: string, node: string): Promise<void> {
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const template = (await factory.implementationTemplate()) as string;
  const override = (await factory.proxyUpgradeTarget(node)) as string;
  const current = await readImplementation(node);
  const initializedVersion = await createInitializerStateReader(ethers.provider)
    .initializedVersion(node);
  let version = '(unreadable)';
  try {
    const engine = await ethers.getContractAt('SyncEngineV2', node);
    version = await engine.version();
  } catch {
    try {
      const empty = await ethers.getContractAt('EmptyLogic', node);
      version = await empty.version();
    } catch {
      // leave unreadable
    }
  }

  const state = describeCanaryState({
    node,
    implementationTemplate: template,
    proxyUpgradeTarget: override,
    currentImplementation: current,
  });

  console.log(JSON.stringify({
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    ...state,
    currentImplementation: current,
    version,
    initializedVersion: initializedVersion.toString(),
    effectiveTarget: resolveEffectiveUpgradeTarget(template, override),
  }, null, 2));
}

export async function setCanaryTarget(
  factoryAddress: string,
  node: string,
  target: string,
  signer: Signer
): Promise<void> {
  await assertHardhatSignerWriteAllowed('Canary proxyUpgradeTarget set', signer);
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress,
    signer
  );
  const registered = await factory.isRegistered(node);
  if (!registered) {
    throw new Error(`Node is not registered on factory: ${node}`);
  }
  const current = (await factory.proxyUpgradeTarget(node)) as string;
  if (getAddress(current) === getAddress(target)) {
    console.log(`proxyUpgradeTarget already ${target}; no-op`);
    return;
  }
  const implInfo = await factory.implementations(target);
  if (!implInfo.approved) {
    const registryVersion = implementationInitializer(
      await createInitializerStateReader(ethers.provider).implementationIdentity(target)
    ).initializedVersion;
    const approveTx = (await factory.approveImplementation(
      target,
      registryVersion
    )) as TransactionResponse;
    console.log(`approveImplementation tx: ${approveTx.hash}`);
    const approveReceipt = await approveTx.wait();
    if (!approveReceipt || approveReceipt.status !== 1) {
      throw new Error(`approveImplementation reverted: ${approveTx.hash}`);
    }
  }
  const tx = (await factory.setProxyUpgradeTarget(
    node,
    target
  )) as TransactionResponse;
  console.log(`setProxyUpgradeTarget tx: ${tx.hash}`);
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) {
    throw new Error(`setProxyUpgradeTarget reverted: ${tx.hash}`);
  }
}

export async function clearCanaryTarget(
  factoryAddress: string,
  node: string,
  signer: Signer
): Promise<void> {
  await assertHardhatSignerWriteAllowed('Canary proxyUpgradeTarget clear', signer);
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress,
    signer
  );
  const current = (await factory.proxyUpgradeTarget(node)) as string;
  if (current === ZeroAddress) {
    console.log('proxyUpgradeTarget already cleared; no-op');
    return;
  }
  const tx = (await factory.setProxyUpgradeTarget(
    node,
    ZeroAddress
  )) as TransactionResponse;
  console.log(`clear proxyUpgradeTarget tx: ${tx.hash}`);
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) {
    throw new Error(`clear proxyUpgradeTarget reverted: ${tx.hash}`);
  }
}

export async function upgradeCanaryNode(
  factoryAddress: string,
  node: string,
  expectedTarget: string,
  signer: Signer
): Promise<void> {
  await assertHardhatSignerWriteAllowed('Canary factory upgradeSpender', signer);
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress,
    signer
  );
  const template = (await factory.implementationTemplate()) as string;
  const override = (await factory.proxyUpgradeTarget(node)) as string;
  if (override === ZeroAddress) {
    throw new Error(
      'Refusing canary upgrade without proxyUpgradeTarget override; use yarn update for fleet upgrades'
    );
  }
  const effective = resolveEffectiveUpgradeTarget(template, override);
  if (effective.toLowerCase() !== expectedTarget.toLowerCase()) {
    throw new Error(
      'Effective target ' +
        effective +
        ' does not match expected canary ' +
        expectedTarget +
        '. Run CANARY_ACTION=set first (without changing global implementationTemplate).'
    );
  }
  assertNoDowngrade(
    await planNodeUpgrades(
      createFactoryUpgradeStateReader(factoryAddress, ethers.provider),
      [node]
    ),
    { networkName: network.name, allowDowngrade: process.env.ALLOW_DOWNGRADE }
  );

  const initializerReader = createInitializerStateReader(ethers.provider);
  const plan = await planNodeInitializers(initializerReader, [
    { node, target: effective },
  ]);
  const [step] = plan;
  console.log(`Initializer plan: ${describeInitializerStep(step)}`);

  const before = await readImplementation(node);
  console.log(`Before upgrade implementation: ${before}`);
  const method = step.upgradeData === '0x' ? 'upgradeSpender' : 'upgradeSpenderWithData';
  const tx = (step.upgradeData === '0x'
    ? await factory.upgradeSpender(node)
    : await factory.upgradeSpenderWithData(node, step.upgradeData)) as TransactionResponse;
  console.log(`${method} tx: ${tx.hash}`);
  const receipt = await tx.wait();
  if (!receipt || receipt.status !== 1) {
    throw new Error(`${method} reverted: ${tx.hash}`);
  }
  const after = await readImplementation(node);
  if (after.toLowerCase() !== expectedTarget.toLowerCase()) {
    throw new Error(
      `Post-upgrade implementation ${after} != canary target ${expectedTarget}`
    );
  }
  await assertNodesInitialized(initializerReader, plan);
  console.log(
    `After upgrade implementation: ${after}, initialized v${await initializerReader.initializedVersion(node)}`
  );
}

async function main(): Promise<void> {
  if (network.name === 'sepolia' || network.name === 'mainnet') {
    console.warn(
      '[bootstrap-only] EOA canary:* uses Factory ADMIN/UPGRADER on the signer. ' +
        'After Timelock handoff/renounce, encode ops with yarn governance:encode-operation ' +
        'and schedule via Safe → Timelock instead.'
    );
  }
  const action = requireAction();
  const deployment = loadDeployment();
  if (!deployment.spenderFactory || !isAddress(deployment.spenderFactory)) {
    throw new Error('deployments file missing spenderFactory');
  }
  const factoryAddress = getAddress(deployment.spenderFactory);
  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    throw new Error('No Hardhat signers configured');
  }

  if (action === 'status') {
    const node =
      process.env.NODE_ADDRESS ||
      process.env.CANARY_NODE ||
      deployment.spenders?.[0];
    if (!node || !isAddress(node)) {
      throw new Error('status requires NODE_ADDRESS or a spender in deployment file');
    }
    await printStatus(factoryAddress, getAddress(node));
    return;
  }

  const node = requireNodeAddress();

  if (action === 'set') {
    const target = await resolveTargetImplementation(deployment);
    const admin = await selectRoleSigner(factoryAddress, 'ADMIN_ROLE', signers);
    console.log(
      `Setting canary override node=${node} target=${target} admin=${await admin.getAddress()}`
    );
    await setCanaryTarget(factoryAddress, node, target, admin);
    await printStatus(factoryAddress, node);
    return;
  }

  if (action === 'clear') {
    const admin = await selectRoleSigner(factoryAddress, 'ADMIN_ROLE', signers);
    console.log(
      `Clearing canary override node=${node} admin=${await admin.getAddress()}`
    );
    await clearCanaryTarget(factoryAddress, node, admin);
    await printStatus(factoryAddress, node);
    return;
  }

  // upgrade
  const expected = await resolveTargetImplementation(deployment);
  const upgrader = await selectRoleSigner(
    factoryAddress,
    'UPGRADER_ROLE',
    signers
  );
  console.log(
    `Canary upgrading node=${node} expected=${expected} upgrader=${await upgrader.getAddress()}`
  );
  await upgradeCanaryNode(factoryAddress, node, expected, upgrader);
  await printStatus(factoryAddress, node);
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}

export { main };
