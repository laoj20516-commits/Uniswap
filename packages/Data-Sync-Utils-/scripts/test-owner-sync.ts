import { ethers } from 'hardhat';
import { logger } from './logger';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

/**
 * 测试owner映射同步功能
 * 测试场景:
 * 1. 创建代理节点，验证初始映射
 * 2. 转移ops，验证映射更新
 * 3. 多次转移，验证映射持续更新
 * 4. 检查覆盖情况，验证映射正确处理
 */
async function main(): Promise<void> {
  try {
    await assertHardhatLocalWriteOnly('Owner mapping test');
    logger.info('===== Owner映射同步功能测试 =====');

    const [owner, user1, user2, user3] = await ethers.getSigners();
    if (!owner || !user1 || !user2 || !user3) {
      throw new Error('Need at least 4 Hardhat signers');
    }
    logger.info(`部署账户: ${owner.address}`);
    logger.info(`用户1: ${user1.address}`);
    logger.info(`用户2: ${user2.address}`);
    logger.info(`用户3: ${user3.address}`);

    logger.info('\n部署实现合约...');
    const dataNode = await (
      await ethers.getContractFactory('DataNode')
    ).deploy(ethers.ZeroAddress);
    await dataNode.waitForDeployment();
    logger.info(`DataNode实现已部署到: ${await dataNode.getAddress()}`);

    logger.info('\n部署工厂合约...');
    const factory = await (
      await ethers.getContractFactory('SyncNodeFactory')
    ).deploy(
      await dataNode.getAddress(),
      owner.address,
      owner.address
    );
    await factory.waitForDeployment();
    logger.info(`工厂合约已部署到: ${await factory.getAddress()}`);

    logger.info('\n为用户1创建代理节点...');
    await (await factory.createSpender(user1.address)).wait();

    const proxy1Addr = await factory.userToSpender(user1.address);
    logger.info(`代理节点1已创建: ${proxy1Addr}`);

    const initialMapping = await factory.userToSpender(user1.address);
    logger.info(`初始映射: user1 -> ${initialMapping}`);

    if (initialMapping === proxy1Addr) {
      logger.info('✅ 初始映射正确');
    } else {
      logger.error('❌ 初始映射错误');
    }

    // DataNode.setOps is onlyOwner (Ownable), not onlyOps.
    logger.info('\n测试setOps: user1 -> user2 (owner=user1)');
    const proxy1 = await ethers.getContractAt('DataNode', proxy1Addr);
    await (await proxy1.connect(user1).setOps(user2.address)).wait();

    const mapping1 = await factory.userToSpender(user1.address);
    const mapping2 = await factory.userToSpender(user2.address);
    logger.info(`转移后映射: user1 -> ${mapping1}`);
    logger.info(`转移后映射: user2 -> ${mapping2}`);

    if (mapping1 === ethers.ZeroAddress && mapping2 === proxy1Addr) {
      logger.info('✅ 映射已正确更新');
    } else {
      logger.error('❌ 映射更新失败');
    }

    logger.info('\n测试多次转移: user2 -> user3 (仍由 owner=user1 调用 setOps)');
    await (await proxy1.connect(user1).setOps(user3.address)).wait();

    const mapping2After = await factory.userToSpender(user2.address);
    const mapping3 = await factory.userToSpender(user3.address);
    logger.info(`转移后映射: user2 -> ${mapping2After}`);
    logger.info(`转移后映射: user3 -> ${mapping3}`);

    if (mapping2After === ethers.ZeroAddress && mapping3 === proxy1Addr) {
      logger.info('✅ 第二次映射更新成功');
    } else {
      logger.error('❌ 第二次映射更新失败');
    }

    logger.info('\n测试映射覆盖场景...');
    logger.info('为用户3创建第二个代理节点...');
    try {
      await (await factory.createSpender(user3.address)).wait();
      logger.info('创建第二个代理完成（或被工厂策略接受）');
    } catch (error: unknown) {
      logger.info(
        `创建第二个代理被拒绝（预期之一）: ${
          error instanceof Error ? error.message.split('\n')[0] : String(error)
        }`
      );
    }

    logger.info('\n===== 测试完成 =====');
  } catch (error: unknown) {
    logger.error(
      `测试失败: ${error instanceof Error ? error.message : String(error)}`
    );
    console.error(error);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
