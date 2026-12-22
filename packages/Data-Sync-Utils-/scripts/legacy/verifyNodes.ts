import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment } from './hardhat-bootstrap';
import { network, ethers as hardhatEthers } from 'hardhat';
import * as ethers from 'ethers';
import type { Eip1193Provider } from 'ethers';
import fs from 'fs';
import path from 'path';
import { getActiveEnvironment } from '../address-config';

/**
 * Legacy alias for scripts/verify-nodes.ts with hardhat bootstrap.
 * Keeps the verifier logic local so dynamic ESM import is unnecessary.
 */
async function main(): Promise<void> {
  await assertLegacyExecutionAllowed('Legacy verifier alias');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });

  const currentEnv = getActiveEnvironment();
  console.log(`[INFO] 当前环境: ${currentEnv}`);
  console.log(`[INFO] 工厂: ${deployment.spenderFactory}`);
  console.log(`[INFO] 实现: ${deployment.implementation}`);
  console.log(`[INFO] 节点数: ${deployment.spenders.length}`);

  const provider = new ethers.BrowserProvider(
    network.provider as Eip1193Provider
  );
  const implementationSlot =
    '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

  const results = [];
  for (const nodeAddress of deployment.spenders) {
    const node = await hardhatEthers.getContractAt('DataNode', nodeAddress);
    const implWord = await provider.getStorage(nodeAddress, implementationSlot);
    const implementation = `0x${implWord.slice(-40)}`;
    let version = 'n/a';
    let owner = 'n/a';
    try {
      version = await node.version();
    } catch {
      /* EmptyLogic has no version */
    }
    try {
      owner = await node.owner();
    } catch {
      /* ignore */
    }
    results.push({ address: nodeAddress, implementation, version, owner });
    console.log(
      `[OK] ${nodeAddress} impl=${implementation} version=${version} owner=${owner}`
    );
  }

  const resultsDir = path.join(process.cwd(), 'results');
  fs.mkdirSync(resultsDir, { recursive: true });
  const out = path.join(
    resultsDir,
    `legacy-verifyNodes-${new Date().toISOString().replace(/:/g, '-')}.json`
  );
  fs.writeFileSync(
    out,
    `${JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        network: network.name,
        environment: currentEnv,
        nodes: results,
      },
      null,
      2
    )}\n`
  );
  console.log(`[SUCCESS] Legacy verifyNodes finished -> ${out}`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
