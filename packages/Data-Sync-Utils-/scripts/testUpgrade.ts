import { viem } from 'hardhat';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';
import { ensureLegacyHardhatDeployment } from './legacy/hardhat-bootstrap';

async function main() {
  try {
    await assertHardhatLocalWriteOnly('Upgrade smoke test');
    console.log('开始测试节点升级功能...\n');

    const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
    const factoryAddress = deployment.spenderFactory as `0x${string}`;
    const nodeAddresses = deployment.spenders as `0x${string}`[];

    console.log('工厂地址:', factoryAddress);
    console.log('节点数量:', nodeAddresses.length);

    const factory = await viem.getContractAt('SyncNodeFactory', factoryAddress);
    console.log('\n工厂合约连接成功');

    const [walletClient] = await viem.getWalletClients();
    const deployer = walletClient.account.address;
    console.log('当前账户地址:', deployer);

    const publicClient = await viem.getPublicClient();

    const UPGRADER_ROLE = await factory.read.UPGRADER_ROLE();
    console.log('UPGRADER_ROLE:', UPGRADER_ROLE);

    const hasRole = await factory.read.hasRole([UPGRADER_ROLE, deployer]);
    console.log('当前账户是否有UPGRADER_ROLE权限:', hasRole);

    if (!hasRole) {
      const DEFAULT_ADMIN_ROLE = await factory.read.DEFAULT_ADMIN_ROLE();
      const isAdmin = await factory.read.hasRole([DEFAULT_ADMIN_ROLE, deployer]);
      console.log('当前账户是否有DEFAULT_ADMIN_ROLE权限:', isAdmin);

      if (isAdmin) {
        console.log('\n授予当前账户UPGRADER_ROLE权限...');
        const grantRoleTx = await factory.write.grantRole([UPGRADER_ROLE, deployer]);
        await publicClient.waitForTransactionReceipt({ hash: grantRoleTx });
        console.log('已成功授予UPGRADER_ROLE权限');
      } else {
        throw new Error('当前账户没有权限授予UPGRADER_ROLE，请使用有管理员权限的账户');
      }
    }

    console.log('\n1. 部署新的实现合约 SyncEngineV2...');
    const syncEngineV2 = await viem.deployContract('SyncEngineV2', [
      '0x0000000000000000000000000000000000000000',
    ]);
    console.log('新实现合约地址:', syncEngineV2.address);

    console.log('\n2. 审批并设置默认升级目标...');
    const approveTx = await factory.write.approveImplementation([
      syncEngineV2.address,
      2n,
    ]);
    await publicClient.waitForTransactionReceipt({ hash: approveTx });
    const setTargetTx = await factory.write.setImplementationTemplate([
      syncEngineV2.address,
    ]);
    await publicClient.waitForTransactionReceipt({ hash: setTargetTx });
    console.log('默认升级目标设置完成');

    console.log('\n3. 检查节点当前版本...');
    const implementationSlot =
      '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
    for (const nodeAddress of nodeAddresses) {
      const node = await viem.getContractAt('DataNode', nodeAddress);
      const implementationAddress = await publicClient.getStorageAt({
        address: nodeAddress,
        slot: implementationSlot as `0x${string}`,
      });
      console.log(`节点 ${nodeAddress} 的实现地址:`, implementationAddress);
      try {
        const version = await node.read.version();
        console.log(`节点 ${nodeAddress} 当前版本:`, version);
      } catch (error) {
        console.error(`节点 ${nodeAddress} 获取版本失败:`, error);
      }
    }

    console.log('\n4. 执行批量升级...');
    const emptyData = '0x';
    const upgradeTx = await factory.write.batchUpgradeSpenders([
      nodeAddresses,
      emptyData,
    ]);
    await publicClient.waitForTransactionReceipt({ hash: upgradeTx });
    console.log('批量升级完成');

    console.log('\n5. 验证升级结果...');
    for (const nodeAddress of nodeAddresses) {
      const node = await viem.getContractAt('DataNode', nodeAddress);
      const implementationAddress = await publicClient.getStorageAt({
        address: nodeAddress,
        slot: implementationSlot as `0x${string}`,
      });
      const version = await node.read.version();
      const owner = (await node.read.owner()) as string;
      console.log(`节点 ${nodeAddress}:`);
      console.log('- 实现地址:', implementationAddress);
      console.log('- 新版本:', version);
      console.log('- 所有者:', owner);
      console.log('- 升级成功 ✅');
    }

    console.log('\n升级测试完成 ✅');
  } catch (error) {
    console.error('\n升级测试失败 ❌:', error);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch(error => {
    console.error(error);
    process.exit(1);
  });
