import { ethers } from 'hardhat';
import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment } from './hardhat-bootstrap';

async function main() {
  await assertLegacyExecutionAllowed('Legacy factory upgrade');
  console.log('当前环境: NODE_ENV =', process.env.NODE_ENV);

  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
  const factoryAddress = process.env.FACTORY_ADDRESS || deployment.spenderFactory;
  console.log('[INFO] 开始使用工厂合约升级节点...');
  console.log('[INFO] 工厂合约地址:', factoryAddress);

  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const allSpenders = await factory.getAllSpenders();
  console.log('[INFO] 找到', allSpenders.length, '个节点需要升级');

  const defaultTarget = await factory.implementationTemplate();
  console.log('[INFO] 默认升级目标:', defaultTarget);

  const [signer] = await ethers.getSigners();
  const address = await signer.getAddress();
  console.log('\n=== 当前签名者 ===');
  console.log('地址:', address);

  const UPGRADER_ROLE = await factory.UPGRADER_ROLE();
  const hasUpgraderRole = await factory.hasRole(UPGRADER_ROLE, address);
  console.log('是否有UPGRADER_ROLE:', hasUpgraderRole);
  if (!hasUpgraderRole) {
    throw new Error('当前账户没有UPGRADER_ROLE');
  }

  if (allSpenders.length === 0) {
    console.log('[INFO] 无节点可升级，bootstrap 已完成验证路径');
    return;
  }

  const proxies = [...allSpenders];
  const tx = await factory.batchUpgradeSpenders(proxies, '0x');
  await tx.wait();
  console.log('[INFO] 批量升级完成');

  for (const spender of proxies) {
    const node = await ethers.getContractAt('DataNode', spender);
    try {
      const version = await node.version();
      console.log(`[INFO] ${spender} version=${version}`);
    } catch {
      console.log(`[INFO] ${spender} version unavailable (EmptyLogic template)`);
    }
  }
  console.log('[SUCCESS] Legacy factory upgrade finished');
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
