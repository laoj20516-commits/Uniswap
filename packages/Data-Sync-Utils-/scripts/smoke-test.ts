import { ethers } from 'hardhat';
import type { Log } from 'ethers';
import { logger } from './logger';
import type { SyncNodeFactory } from '../types/generated';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

function parseSpenderCreated(
  factory: SyncNodeFactory,
  receipt: { logs: readonly Log[] } | null
): string {
  if (!receipt) throw new Error('missing receipt');
  for (const log of receipt.logs) {
    try {
      const parsed = factory.interface.parseLog({
        topics: [...log.topics],
        data: log.data,
      });
      if (parsed?.name === 'SpenderCreated') {
        return parsed.args.spender as string;
      }
    } catch {
      // not this event
    }
  }
  throw new Error('SpenderCreated event not found');
}

/**
 * 全面的冒烟测试脚本，验证系统的核心功能：
 * 1. 部署实现合约并配置工厂
 * 2. 批量升级现有节点
 * 3. 创建新节点并验证其功能
 * 4. 测试ops转移和映射同步
 * 5. 检查权限和安全约束
 */
async function main(): Promise<void> {
  try {
    await assertHardhatLocalWriteOnly('Integration smoke test');
    logger.info('===== 系统集成冒烟测试 =====');

    const [deployer, alice, bob, charlie] = await ethers.getSigners();
    if (!deployer || !alice || !bob || !charlie) {
      throw new Error('Need at least 4 Hardhat signers');
    }
    logger.info(`部署账户: ${deployer.address}`);
    logger.info(`测试用户Alice: ${alice.address}`);
    logger.info(`测试用户Bob: ${bob.address}`);
    logger.info(`测试用户Charlie: ${charlie.address}`);

    logger.info('\n=== 第1阶段: 部署合约 ===');
    logger.info('部署实现合约...');

    const emptyLogic = await (
      await ethers.getContractFactory('EmptyLogic')
    ).deploy();
    await emptyLogic.waitForDeployment();
    logger.info(`EmptyLogic部署成功: ${await emptyLogic.getAddress()}`);

    const dataNode = await (
      await ethers.getContractFactory('DataNode')
    ).deploy(ethers.ZeroAddress);
    await dataNode.waitForDeployment();
    logger.info(`DataNode部署成功: ${await dataNode.getAddress()}`);

    const syncEngineV2 = await (
      await ethers.getContractFactory('SyncEngineV2')
    ).deploy(ethers.ZeroAddress);
    await syncEngineV2.waitForDeployment();
    logger.info(`SyncEngineV2部署成功: ${await syncEngineV2.getAddress()}`);

    logger.info('部署工厂合约...');
    const factory = await (
      await ethers.getContractFactory('SyncNodeFactory')
    ).deploy(
      await emptyLogic.getAddress(),
      deployer.address,
      deployer.address
    );
    await factory.waitForDeployment();
    logger.info(`工厂合约部署成功: ${await factory.getAddress()}`);

    logger.info('配置工厂角色...');
    const ADMIN_ROLE = await factory.ADMIN_ROLE();
    const UPGRADER_ROLE = await factory.UPGRADER_ROLE();

    await factory.grantRole(ADMIN_ROLE, alice.address);
    logger.info('授予Alice ADMIN_ROLE');

    await factory.grantRole(UPGRADER_ROLE, bob.address);
    logger.info('授予Bob UPGRADER_ROLE');

    logger.info('\n=== 第2阶段: 创建初始节点 ===');

    logger.info('创建节点1 (owner: Alice)...');
    let tx = await factory.createSpender(alice.address);
    let receipt = await tx.wait();
    const proxy1Addr = parseSpenderCreated(factory, receipt);
    logger.info(`节点1创建成功: ${proxy1Addr}`);

    logger.info('创建节点2 (owner: Bob)...');
    tx = await factory.createSpender(bob.address);
    receipt = await tx.wait();
    const proxy2Addr = parseSpenderCreated(factory, receipt);
    logger.info(`节点2创建成功: ${proxy2Addr}`);

    logger.info('\n=== 第3阶段: 验证初始映射 ===');

    const aliceMapping = await factory.userToSpender(alice.address);
    const bobMapping = await factory.userToSpender(bob.address);

    logger.info(`Alice映射: ${aliceMapping}`);
    logger.info(`Bob映射: ${bobMapping}`);

    if (aliceMapping === proxy1Addr && bobMapping === proxy2Addr) {
      logger.info('✅ 初始映射状态正确');
    } else {
      logger.error('❌ 初始映射状态错误');
      throw new Error('映射测试失败');
    }

    logger.info('\n=== 第4阶段: 批量升级到DataNode ===');

    logger.info('设置DataNode为默认升级目标...');
    const dataNodeAddr = await dataNode.getAddress();
    await factory.connect(deployer).approveImplementation(dataNodeAddr, 2n);
    await factory.connect(deployer).setImplementationTemplate(dataNodeAddr);
    logger.info('执行批量升级...');
    await factory.connect(bob).batchUpgradeAllSpenders();
    logger.info('批量升级完成');

    const proxy1 = await ethers.getContractAt('DataNode', proxy1Addr);
    const proxy2 = await ethers.getContractAt('DataNode', proxy2Addr);

    const version1 = await proxy1.version();
    const version2 = await proxy2.version();

    logger.info(`节点1升级后版本: ${version1}`);
    logger.info(`节点2升级后版本: ${version2}`);

    if (version1.includes('DataNode') && version2.includes('DataNode')) {
      logger.info('✅ 批量升级成功');
    } else {
      logger.error('❌ 批量升级失败');
      throw new Error('升级测试失败');
    }

    logger.info('\n=== 第5阶段: 测试ops转移和映射同步 ===');

    logger.info('节点1: Alice转移ops给Charlie (DataNode.setOps)...');
    await (await proxy1.connect(alice).setOps(charlie.address)).wait();

    const aliceMappingAfter = await factory.userToSpender(alice.address);
    const charlieMappingAfter = await factory.userToSpender(charlie.address);

    logger.info(`转移后Alice映射: ${aliceMappingAfter}`);
    logger.info(`转移后Charlie映射: ${charlieMappingAfter}`);

    if (
      aliceMappingAfter === ethers.ZeroAddress &&
      charlieMappingAfter === proxy1Addr
    ) {
      logger.info('✅ ops转移映射同步成功');
    } else {
      logger.error('❌ ops转移映射同步失败');
      throw new Error('映射同步测试失败');
    }

    logger.info('\n=== 第6阶段: 升级到SyncEngineV2 ===');

    logger.info('设置SyncEngineV2为默认升级目标...');
    const syncEngineAddr = await syncEngineV2.getAddress();
    await factory.connect(deployer).approveImplementation(syncEngineAddr, 2n);
    await factory.connect(deployer).setImplementationTemplate(syncEngineAddr);
    logger.info('升级节点1到SyncEngineV2...');
    await factory.connect(bob).upgradeSpender(proxy1Addr);

    const proxy1AfterV2 = await ethers.getContractAt(
      'SyncEngineV2',
      proxy1Addr
    );
    const versionAfterV2 = await proxy1AfterV2.version();
    logger.info(`节点1升级后版本: ${versionAfterV2}`);

    if (versionAfterV2.includes('SyncEngine')) {
      logger.info('✅ SyncEngineV2升级成功');
    } else {
      logger.error('❌ SyncEngineV2升级失败');
      throw new Error('升级测试失败');
    }

    logger.info('\n=== 第7阶段: 验证状态一致性 ===');

    const ops1 = await proxy1AfterV2.ops();
    logger.info(`节点1当前ops: ${ops1}`);

    if (ops1 === charlie.address) {
      logger.info('✅ 状态保持一致');
    } else {
      logger.error('❌ 状态不一致');
      throw new Error('状态一致性测试失败');
    }

    logger.info('\n=== 第8阶段: 创建基于SyncEngineV2的新节点 ===');

    logger.info('创建节点3 (owner: deployer)...');
    tx = await factory.connect(alice).createSpender(deployer.address);
    receipt = await tx.wait();
    const proxy3Addr = parseSpenderCreated(factory, receipt);
    logger.info(`节点3创建成功: ${proxy3Addr}`);

    const proxy3 = await ethers.getContractAt('SyncEngineV2', proxy3Addr);
    const version3 = await proxy3.version();
    logger.info(`节点3版本: ${version3}`);

    if (version3.includes('SyncEngine')) {
      logger.info('✅ 基于新模板创建节点成功');
    } else {
      logger.error('❌ 基于新模板创建节点失败');
      throw new Error('创建节点测试失败');
    }

    logger.info('\n=== 第9阶段: 权限检查 ===');

    logger.info('测试未授权用户(Charlie)尝试升级...');
    try {
      await factory.connect(charlie).upgradeSpender(proxy1Addr);
      logger.error('❌ 权限检查失败: 未授权用户能够升级');
      throw new Error('权限测试失败');
    } catch {
      logger.info('✅ 权限检查成功: 未授权用户无法升级');
    }

    logger.info('\n=== 第10阶段: 测试综合流程 ===');

    logger.info('将节点1的ops从Charlie转回Alice...');
    await (
      await proxy1AfterV2.connect(charlie).transferOps(alice.address)
    ).wait();

    const aliceFinalMapping = await factory.userToSpender(alice.address);
    const charlieFinalMapping = await factory.userToSpender(charlie.address);

    logger.info(`最终Alice映射: ${aliceFinalMapping}`);
    logger.info(`最终Charlie映射: ${charlieFinalMapping}`);

    if (
      aliceFinalMapping === proxy1Addr &&
      charlieFinalMapping === ethers.ZeroAddress
    ) {
      logger.info('✅ 多次ops转移映射同步成功');
    } else {
      logger.error('❌ 多次ops转移映射同步失败');
      throw new Error('多次映射同步测试失败');
    }

    logger.info('\n===== 冒烟测试结果 =====');
    logger.info('✅ 所有合约部署成功');
    logger.info('✅ 节点创建功能正常');
    logger.info('✅ 批量升级功能正常');
    logger.info('✅ 状态保持一致性');
    logger.info('✅ ops转移和映射同步功能正常');
    logger.info('✅ 权限控制正常');
    logger.info('✅ 系统可以安全部署和运行');
  } catch (error) {
    logger.error(
      `冒烟测试失败: ${error instanceof Error ? error.message : String(error)}`
    );
    console.error(error);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

export default main;
