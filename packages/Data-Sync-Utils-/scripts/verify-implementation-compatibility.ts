import { ethers } from 'hardhat';
import type { SyncNodeFactory } from '../types/generated';
import { logger } from './logger';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

type StateReader = {
  ops(): Promise<string>;
  maxBatchSize(): Promise<bigint>;
};

async function requireState(
  label: string,
  proxy: StateReader,
  expectedOps: string,
  expectedBatch: bigint
): Promise<void> {
  const ops = await proxy.ops();
  const batch = await proxy.maxBatchSize();
  if (ops.toLowerCase() !== expectedOps.toLowerCase()) {
    throw new Error(`${label}: ops mismatch ${ops} != ${expectedOps}`);
  }
  if (batch !== expectedBatch) {
    throw new Error(
      `${label}: maxBatchSize mismatch ${batch} != ${expectedBatch}`
    );
  }
  logger.info(`✅ ${label}: ops/maxBatchSize 保持一致`);
}

async function setApprovedTemplate(
  factory: SyncNodeFactory,
  impl: string
): Promise<void> {
  const info = await factory.getImplementationInfo(impl);
  if (!info.approved) {
    await (await factory.approveImplementation(impl, 2n)).wait();
  } else {
    // Registry requires monotonic versions when re-approving the same address.
    const nextVersion = info.version + 1n;
    await (await factory.approveImplementation(impl, nextVersion)).wait();
  }
  await (await factory.setImplementationTemplate(impl)).wait();
}

/**
 * 验证 EmptyLogic / DataNode / SyncEngineV2 升级路径的存储兼容性。
 * EmptyLogic 无 setMaxBatchSize；先升到 DataNode/SyncEngine 再写入状态。
 */
async function main() {
  try {
    await assertHardhatLocalWriteOnly('Implementation compatibility test');
    logger.info('===== 实现合约兼容性验证 =====');

    const [owner, user1, user2] = await ethers.getSigners();
    if (!owner || !user1 || !user2) {
      throw new Error('Need at least 3 Hardhat signers');
    }
    logger.info(`测试账户: ${owner.address}`);

    logger.info('部署所有实现合约...');
    const emptyLogic = await (
      await ethers.getContractFactory('EmptyLogic')
    ).deploy();
    await emptyLogic.waitForDeployment();

    const dataNode = await (
      await ethers.getContractFactory('DataNode')
    ).deploy(ethers.ZeroAddress);
    await dataNode.waitForDeployment();

    const syncEngineV2 = await (
      await ethers.getContractFactory('SyncEngineV2')
    ).deploy(ethers.ZeroAddress);
    await syncEngineV2.waitForDeployment();

    logger.info(`EmptyLogic: ${await emptyLogic.getAddress()}`);
    logger.info(`DataNode: ${await dataNode.getAddress()}`);
    logger.info(`SyncEngineV2: ${await syncEngineV2.getAddress()}`);

    logger.info('部署工厂合约...');
    const factory = await (
      await ethers.getContractFactory('SyncNodeFactory')
    ).deploy(
      await emptyLogic.getAddress(),
      owner.address,
      owner.address
    );
    await factory.waitForDeployment();
    logger.info(`工厂: ${await factory.getAddress()}`);

    logger.info('创建测试代理节点 (EmptyLogic)...');
    await (await factory.createSpender(owner.address)).wait();
    const proxyAddr = await factory.userToSpender(owner.address);
    logger.info(`代理: ${proxyAddr}`);

    // EmptyLogic has no setter — upgrade to DataNode to mutate shared storage.
    await setApprovedTemplate(factory, await dataNode.getAddress());
    await (await factory.upgradeSpender(proxyAddr)).wait();

    let dataProxy = await ethers.getContractAt('DataNode', proxyAddr);
    await (await dataProxy.setMaxBatchSize(75)).wait();
    const expectedOps = await dataProxy.ops();
    const expectedBatch = await dataProxy.maxBatchSize();
    logger.info(
      `基准状态: ops=${expectedOps}, maxBatchSize=${expectedBatch}`
    );

    logger.info('\n===== 升级路径1 EmptyLogic <- DataNode <- SyncEngine =====');

    await setApprovedTemplate(factory, await syncEngineV2.getAddress());
    await (await factory.upgradeSpender(proxyAddr)).wait();
    let engineProxy = await ethers.getContractAt('SyncEngineV2', proxyAddr);
    logger.info(`版本: ${await engineProxy.version()}`);
    await requireState(
      'DataNode->SyncEngineV2',
      engineProxy,
      expectedOps,
      expectedBatch
    );

    await setApprovedTemplate(factory, await emptyLogic.getAddress());
    await (await factory.upgradeSpender(proxyAddr)).wait();
    let emptyProxy = await ethers.getContractAt('EmptyLogic', proxyAddr);
    logger.info(`版本: ${await emptyProxy.version()}`);
    await requireState(
      'SyncEngineV2->EmptyLogic',
      emptyProxy,
      expectedOps,
      expectedBatch
    );

    await setApprovedTemplate(factory, await dataNode.getAddress());
    await (await factory.upgradeSpender(proxyAddr)).wait();
    dataProxy = await ethers.getContractAt('DataNode', proxyAddr);
    logger.info(`版本: ${await dataProxy.version()}`);
    await requireState(
      'EmptyLogic->DataNode',
      dataProxy,
      expectedOps,
      expectedBatch
    );

    logger.info('\n===== 升级路径2 起始 SyncEngineV2 =====');
    await setApprovedTemplate(factory, await syncEngineV2.getAddress());
    await (await factory.createSpender(user1.address)).wait();
    const proxy2Addr = await factory.userToSpender(user1.address);
    logger.info(`第二代理: ${proxy2Addr}`);

    engineProxy = await ethers.getContractAt('SyncEngineV2', proxy2Addr);
    await (await engineProxy.connect(user1).setMaxBatchSize(100)).wait();
    const expected2Ops = await engineProxy.ops();
    const expected2Batch = await engineProxy.maxBatchSize();

    await setApprovedTemplate(factory, await dataNode.getAddress());
    await (await factory.upgradeSpender(proxy2Addr)).wait();
    dataProxy = await ethers.getContractAt('DataNode', proxy2Addr);
    await requireState(
      'SyncEngineV2->DataNode',
      dataProxy,
      expected2Ops,
      expected2Batch
    );

    await setApprovedTemplate(factory, await emptyLogic.getAddress());
    await (await factory.upgradeSpender(proxy2Addr)).wait();
    emptyProxy = await ethers.getContractAt('EmptyLogic', proxy2Addr);
    await requireState(
      'DataNode->EmptyLogic',
      emptyProxy,
      expected2Ops,
      expected2Batch
    );

    await setApprovedTemplate(factory, await syncEngineV2.getAddress());
    await (await factory.upgradeSpender(proxy2Addr)).wait();
    engineProxy = await ethers.getContractAt('SyncEngineV2', proxy2Addr);
    await requireState(
      'EmptyLogic->SyncEngineV2',
      engineProxy,
      expected2Ops,
      expected2Batch
    );

    logger.info('\n===== 测试 Owner / ops 同步 =====');
    const beforeUser1 = await factory.userToSpender(user1.address);
    await (await engineProxy.connect(user1).transferOps(user2.address)).wait();
    const afterUser1 = await factory.userToSpender(user1.address);
    const afterUser2 = await factory.userToSpender(user2.address);
    if (
      afterUser1 === ethers.ZeroAddress &&
      afterUser2.toLowerCase() === proxy2Addr.toLowerCase() &&
      beforeUser1.toLowerCase() === proxy2Addr.toLowerCase()
    ) {
      logger.info('✅ Owner/ops 同步功能正常');
    } else {
      throw new Error(
        `Owner sync unexpected: before=${beforeUser1} after1=${afterUser1} after2=${afterUser2}`
      );
    }

    logger.info('\n===== 兼容性验证结果 =====');
    logger.info('✅ EmptyLogic / DataNode / SyncEngineV2 存储布局可互换升级');
    logger.info('✅ ops 与 maxBatchSize 在升级路径中保持一致');
    logger.info('✅ transferOps 同步工厂映射正常');
  } catch (error) {
    logger.error(
      `验证失败: ${error instanceof Error ? error.message : String(error)}`
    );
    console.error(error);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
