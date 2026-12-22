/**
 * Legacy multi-node deploy smoke for Hardhat.
 * Avoids the old contractsConfig/session machinery that assumed a live localhost RPC.
 */
import { ethers } from 'hardhat';
import { assertLegacyExecutionAllowed } from './guard';
import {
  ensureLegacyHardhatDeployment,
  writeLegacyDeploymentArtifacts,
} from './hardhat-bootstrap';

async function main(): Promise<void> {
  await assertLegacyExecutionAllowed('Legacy multi-node deployment');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    deployment.spenderFactory
  );
  const signers = await ethers.getSigners();
  const owners = signers.slice(1, 4); // accounts #1-#3
  const created: string[] = [...deployment.spenders];

  for (const owner of owners) {
    const existing = await factory.userToSpender(owner.address);
    if (existing !== ethers.ZeroAddress) {
      console.log(`skip existing ${owner.address} -> ${existing}`);
      if (!created.includes(existing)) created.push(existing);
      continue;
    }
    await (await factory.createSpender(owner.address)).wait();
    const node = await factory.userToSpender(owner.address);
    created.push(node);
    console.log(`created ${owner.address} -> ${node}`);
  }

  writeLegacyDeploymentArtifacts({
    ...deployment,
    spenders: created,
    lastUpdated: new Date().toISOString(),
  });
  console.log(`[SUCCESS] Legacy deploy-multiple-nodes created ${created.length} nodes`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
