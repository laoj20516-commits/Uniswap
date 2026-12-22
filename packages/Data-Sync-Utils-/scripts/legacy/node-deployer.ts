/**
 * Legacy single-node deployer smoke for Hardhat.
 */
import { ethers } from 'hardhat';
import { assertLegacyExecutionAllowed } from './guard';
import {
  ensureLegacyHardhatDeployment,
  writeLegacyDeploymentArtifacts,
} from './hardhat-bootstrap';

async function main(): Promise<void> {
  await assertLegacyExecutionAllowed('Legacy node deployment');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
  const [deployer, owner] = await ethers.getSigners();
  const target = owner ?? deployer;
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    deployment.spenderFactory
  );

  let node = await factory.userToSpender(target.address);
  if (node === ethers.ZeroAddress) {
    await (await factory.createSpender(target.address)).wait();
    node = await factory.userToSpender(target.address);
  }

  writeLegacyDeploymentArtifacts({
    ...deployment,
    spenders: Array.from(new Set([...deployment.spenders, node])),
    lastUpdated: new Date().toISOString(),
  });
  console.log(`[SUCCESS] Legacy node-deployer node=${node} owner=${target.address}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
