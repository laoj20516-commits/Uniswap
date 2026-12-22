import { viem } from 'hardhat';
import { Address } from 'viem';
import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment } from './hardhat-bootstrap';

async function main() {
  await assertLegacyExecutionAllowed('Legacy viem factory upgrade');
  console.log('当前环境: NODE_ENV =', process.env.NODE_ENV);

  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
  const factoryAddress = (process.env.FACTORY_ADDRESS ||
    deployment.spenderFactory) as Address;

  console.log('[INFO] 开始使用工厂合约升级节点...');
  console.log('[INFO] 工厂合约地址:', factoryAddress);

  const publicClient = await viem.getPublicClient();
  const factoryContract = await viem.getContractAt(
    'SyncNodeFactory',
    factoryAddress
  );

  const allSpenders = (await factoryContract.read.getAllSpenders()) as Address[];
  console.log('[INFO] 找到', allSpenders.length, '个节点需要升级');

  const defaultTarget = await factoryContract.read.implementationTemplate();
  console.log('[INFO] 默认升级目标:', defaultTarget);

  if (allSpenders.length === 0) {
    console.log('[INFO] 无节点可升级，bootstrap 已完成验证路径');
    return;
  }

  const hash = await factoryContract.write.batchUpgradeSpenders([
    allSpenders,
    '0x',
  ]);
  await publicClient.waitForTransactionReceipt({ hash });
  console.log('[SUCCESS] Legacy viem factory upgrade finished');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
