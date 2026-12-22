import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';

async function main(): Promise<void> {
  const deploymentPath = path.join(
    process.cwd(),
    'deployments',
    'localhost-deployment.json'
  );
  const dep = JSON.parse(fs.readFileSync(deploymentPath, 'utf8')) as {
    spenderFactory: string;
    spenders: string[];
    deployer: string;
    emptyLogicImpl?: string;
    implementation?: string;
  };

  if (!dep.spenders?.length) {
    throw new Error('localhost-deployment.json has no spenders; create a node first');
  }

  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    dep.spenderFactory
  );
  const node = await ethers.getContractAt('SyncEngineV2', dep.spenders[0]);
  const [deployer] = await ethers.getSigners();
  const adminRole = await factory.ADMIN_ROLE();
  const upgraderRole = await factory.UPGRADER_ROLE();
  const implSlot =
    '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const implRaw = await ethers.provider.getStorage(dep.spenders[0], implSlot);
  const implementation = ethers.getAddress(`0x${implRaw.slice(-40)}`);

  const report = {
    network: network.name,
    chainId: Number((await ethers.provider.getNetwork()).chainId),
    factory: {
      address: dep.spenderFactory,
      implementationTemplate: await factory.implementationTemplate(),
      spenderCount: Number(await factory.getSpenderCount()),
      userToSpender: await factory.userToSpender(dep.deployer),
      proxyUpgradeTarget: await factory.proxyUpgradeTarget(dep.spenders[0]),
      deployerHasAdmin: await factory.hasRole(adminRole, deployer.address),
      deployerHasUpgrader: await factory.hasRole(
        upgraderRole,
        deployer.address
      ),
    },
    node: {
      address: dep.spenders[0],
      owner: await node.owner(),
      ops: await node.ops(),
      factory: await node.factory(),
      maxBatchSize: Number(await node.maxBatchSize()),
      version: await node.version(),
      implementationSlot: implementation,
    },
    deploymentFile: {
      emptyLogicImpl: dep.emptyLogicImpl,
      implementation: dep.implementation,
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
