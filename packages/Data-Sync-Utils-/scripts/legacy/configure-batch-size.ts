import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment } from './hardhat-bootstrap';

function getBatchSize(): number {
  if (process.env.BATCH_SIZE && !isNaN(parseInt(process.env.BATCH_SIZE))) {
    const size = parseInt(process.env.BATCH_SIZE);
    console.log(`从环境变量获取批处理大小: ${size}`);
    return size;
  }
  const defaultSize = 20;
  console.log(`未找到批处理大小设置，使用默认值: ${defaultSize}`);
  return defaultSize;
}

async function main() {
  await assertLegacyExecutionAllowed('Legacy batch-size configuration');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
  const batchSize = getBatchSize();
  console.log(`使用批处理大小: ${batchSize}`);

  const nodeAddresses = deployment.spenders;
  if (nodeAddresses.length === 0) {
    console.log('❌ 未找到任何节点地址');
    return;
  }

  const [signer, ownerSigner] = await ethers.getSigners();
  // Bootstrap creates spender for account #1 (ownerIndex: 1).
  const actor = ownerSigner ?? signer;
  console.log(`操作员: ${actor.address}`);

  for (const nodeAddress of nodeAddresses) {
    console.log(`\n处理节点: ${nodeAddress}`);
    try {
      const processor = await ethers.getContractAt(
        'SyncEngineV2',
        nodeAddress,
        actor
      );
      const owner = await processor.owner();
      console.log(`所有者: ${owner}`);
      const current = await processor.maxBatchSize();
      console.log(`当前批处理大小: ${current}`);
      if (owner.toLowerCase() !== actor.address.toLowerCase()) {
        console.log('跳过：签名者不是节点 owner');
        continue;
      }
      if (current === BigInt(batchSize)) {
        console.log(`✅ 批处理大小已经是 ${batchSize}`);
        continue;
      }
      const tx = await processor.setMaxBatchSize(batchSize);
      await tx.wait();
      console.log(`更新后批处理大小: ${await processor.maxBatchSize()}`);
    } catch (error: unknown) {
      console.error(
        `节点 ${nodeAddress} 处理失败:`,
        error instanceof Error ? error.message : error
      );
      process.exitCode = 1;
    }
  }

  const legacyPath = path.join(
    __dirname,
    `../deployments/${network.name}-deployment.json`
  );
  if (fs.existsSync(legacyPath)) {
    const raw = JSON.parse(fs.readFileSync(legacyPath, 'utf8')) as Record<
      string,
      unknown
    >;
    fs.writeFileSync(
      legacyPath,
      `${JSON.stringify({ ...raw, spenders: nodeAddresses }, null, 2)}\n`
    );
  }
  console.log('\n[SUCCESS] Legacy configure-batch-size finished');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
