import fs from 'fs';
import path from 'path';
import { ethers, network } from 'hardhat';

export interface LegacyHardhatDeployment {
  network: string;
  chainId: number;
  spenderFactory: string;
  emptyLogicImpl: string;
  syncEngineV2: string;
  syncEngineV2Impl: string;
  implementation: string;
  dataNodeImpl?: string;
  spenders: string[];
  deployer: string;
  admins: string[];
  upgraders: string[];
  deploymentTime: string;
  timestamp: number;
  lastUpdated: string;
  lastUpgradeTime?: string;
  batchSize?: number;
  environment?: string;
  contracts: {
    EmptyLogic: string;
    SyncNodeFactory: string;
    SyncEngineV2: string;
  };
}

function isLocalHardhatNetwork(): boolean {
  const name = network.name;
  return name === 'hardhat' || name === 'localhost';
}

/**
 * Only the running network's own records: an ephemeral in-process `hardhat` run must never
 * overwrite `localhost-deployment.json`, which describes the persistent 127.0.0.1:8545 chain.
 */
export function resolveLegacyDeploymentPaths(networkName = network.name): string[] {
  return [
    path.join(process.cwd(), 'deployments', `${networkName}-deployment.json`),
    path.join(process.cwd(), 'scripts', 'deployments', `${networkName}-deployment.json`),
  ];
}

export function writeLegacyDeploymentArtifacts(
  data: LegacyHardhatDeployment
): void {
  for (const filePath of resolveLegacyDeploymentPaths(data.network)) {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`);
  }
}

export async function loadLiveFactoryOrBootstrap(options?: {
  ownerIndex?: number;
}): Promise<{
  deployment: LegacyHardhatDeployment;
  factoryAddress: string;
  bootstrapped: boolean;
}> {
  if (!isLocalHardhatNetwork()) {
    throw new Error(
      `Legacy hardhat bootstrap is only allowed on hardhat/localhost (got ${network.name})`
    );
  }

  const [deployer, secondary] = await ethers.getSigners();
  if (!deployer) {
    throw new Error('No Hardhat signer available');
  }
  const owner =
    options?.ownerIndex === 0
      ? deployer
      : secondary ?? deployer;

  const emptyLogic = await (await ethers.getContractFactory('EmptyLogic')).deploy();
  await emptyLogic.waitForDeployment();
  const emptyLogicAddr = await emptyLogic.getAddress();

  const factory = await (
    await ethers.getContractFactory('SyncNodeFactory')
  ).deploy(emptyLogicAddr, deployer.address, deployer.address);
  await factory.waitForDeployment();
  const factoryAddr = await factory.getAddress();

  const syncEngine = await (
    await ethers.getContractFactory('SyncEngineV2')
  ).deploy(ethers.ZeroAddress);
  await syncEngine.waitForDeployment();
  const syncEngineAddr = await syncEngine.getAddress();

  await (await factory.approveImplementation(syncEngineAddr, 2)).wait();
  await (await factory.setImplementationTemplate(syncEngineAddr)).wait();
  await (await factory.createSpender(owner.address)).wait();
  const spender = await factory.userToSpender(owner.address);

  const now = new Date().toISOString();
  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const deployment: LegacyHardhatDeployment = {
    network: network.name,
    chainId,
    spenderFactory: factoryAddr,
    emptyLogicImpl: emptyLogicAddr,
    syncEngineV2: syncEngineAddr,
    syncEngineV2Impl: syncEngineAddr,
    implementation: syncEngineAddr,
    spenders: [spender],
    deployer: deployer.address,
    admins: [deployer.address],
    upgraders: [deployer.address],
    deploymentTime: now,
    timestamp: Date.now(),
    lastUpdated: now,
    environment: 'development',
    contracts: {
      EmptyLogic: emptyLogicAddr,
      SyncNodeFactory: factoryAddr,
      SyncEngineV2: syncEngineAddr,
    },
  };
  writeLegacyDeploymentArtifacts(deployment);
  console.log(
    `[legacy-bootstrap] factory=${factoryAddr} spender=${spender} network=${network.name}`
  );
  return { deployment, factoryAddress: factoryAddr, bootstrapped: true };
}

export async function ensureLegacyHardhatDeployment(options?: {
  ownerIndex?: number;
}): Promise<LegacyHardhatDeployment> {
  const { deployment } = await loadLiveFactoryOrBootstrap(options);
  return deployment;
}
