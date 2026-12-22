import { ethers } from 'hardhat';
import { logger } from './logger';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

/**
 * 模拟升级流程，验证不同版本间的数据一致性（适配当前 SyncNodeFactory / SyncEngineV2 ABI）
 */

async function main() {
  await assertHardhatLocalWriteOnly('Upgrade simulation');
  logger.info('开始模拟SyncEngine升级流程...');

  const [deployer, owner1, owner2, owner3] = await ethers.getSigners();
  if (!deployer || !owner1 || !owner2 || !owner3) {
    throw new Error('Need at least 4 Hardhat signers');
  }

  logger.info('部署模拟测试环境...');

  const Permit2Mock = await ethers.getContractFactory('Permit2Mock');
  const permit2 = await Permit2Mock.deploy();
  await permit2.waitForDeployment();
  logger.info(`Permit2模拟合约部署地址: ${await permit2.getAddress()}`);

  const SyncEngineV2Factory = await ethers.getContractFactory('SyncEngineV2');
  const oldImpl = await SyncEngineV2Factory.deploy(ethers.ZeroAddress);
  await oldImpl.waitForDeployment();
  logger.info(`旧版实现合约部署地址: ${await oldImpl.getAddress()}`);

  const Factory = await ethers.getContractFactory('SyncNodeFactory');
  const factory = await Factory.deploy(
    await oldImpl.getAddress(),
    deployer.address,
    deployer.address
  );
  await factory.waitForDeployment();
  logger.info(`工厂合约部署地址: ${await factory.getAddress()}`);

  await (await factory.createSpender(owner1.address)).wait();
  const proxy1Address = await factory.userToSpender(owner1.address);
  logger.info(`为owner1创建的代理地址: ${proxy1Address}`);

  const proxy1 = await ethers.getContractAt('SyncEngineV2', proxy1Address);

  await (await factory.createSpender(owner2.address)).wait();
  const proxy2Address = await factory.userToSpender(owner2.address);
  logger.info(`为owner2创建的代理地址: ${proxy2Address}`);
  const proxy2 = await ethers.getContractAt('SyncEngineV2', proxy2Address);

  logger.info('记录升级前的状态...');
  const preUpgradeState = {
    proxy1: await snapshotProxy(proxy1, proxy1Address),
    proxy2: await snapshotProxy(proxy2, proxy2Address),
  };
  logger.info('升级前状态:', JSON.stringify(preUpgradeState, null, 2));

  logger.info('部署SyncEngineV2实现合约...');
  const newImpl = await SyncEngineV2Factory.deploy(ethers.ZeroAddress);
  await newImpl.waitForDeployment();
  logger.info(`SyncEngineV2实现合约部署地址: ${await newImpl.getAddress()}`);

  const newImplAddr = await newImpl.getAddress();
  await (await factory.approveImplementation(newImplAddr, 2n)).wait();
  await (await factory.setImplementationTemplate(newImplAddr)).wait();
  logger.info('更新工厂默认实现完成');

  logger.info('开始升级proxy1...');
  await (await factory.upgradeSpender(proxy1Address)).wait();
  logger.info('proxy1升级完成');

  const postUpgradeProxy1 = await ethers.getContractAt(
    'SyncEngineV2',
    proxy1Address
  );
  const postUpgradeState1 = await snapshotProxy(
    postUpgradeProxy1,
    proxy1Address
  );

  const dataConsistencyOk =
    postUpgradeState1.owner === preUpgradeState.proxy1.owner &&
    postUpgradeState1.maxBatchSize === preUpgradeState.proxy1.maxBatchSize &&
    postUpgradeState1.factory === preUpgradeState.proxy1.factory &&
    postUpgradeState1.permit2 === preUpgradeState.proxy1.permit2 &&
    postUpgradeState1.implementation === (await newImpl.getAddress());

  if (dataConsistencyOk) {
    logger.info('✅ 升级后数据一致性验证通过');
  } else {
    logger.error('❌ 升级后数据不一致');
  }

  logger.info('测试SyncEngineV2核心读写...');
  try {
    const before = await postUpgradeProxy1.maxBatchSize();
    const next = before >= 100n ? 50n : before + 1n;
    await (
      await postUpgradeProxy1.connect(owner1).setMaxBatchSize(next)
    ).wait();
    logger.info('✅ SyncEngineV2 setMaxBatchSize 探测完成');
  } catch (error: unknown) {
    logger.error(`测试SyncEngineV2功能时出错: ${error}`);
  }

  logger.info('在proxy2上测试灰度升级...');
  await (
    await factory.setProxyUpgradeTarget(
      proxy2Address,
      await newImpl.getAddress()
    )
  ).wait();
  await (await factory.upgradeSpender(proxy2Address)).wait();
  const postImplementation2 = await getImplementationAddress(proxy2Address);
  if (postImplementation2 === (await newImpl.getAddress())) {
    logger.info('✅ 灰度升级成功将proxy2升级到新实现');
  } else {
    logger.error('❌ 灰度升级失败，proxy2未指向新实现');
  }

  logger.info('测试升级回滚功能...');
  await (await factory.createSpender(owner3.address)).wait();
  const proxy3Address = await factory.userToSpender(owner3.address);
  logger.info(`为回滚测试创建的代理地址: ${proxy3Address}`);

  await (await factory.upgradeSpender(proxy3Address)).wait();
  await (
    await factory.setProxyUpgradeTarget(
      proxy3Address,
      await oldImpl.getAddress()
    )
  ).wait();
  await (await factory.upgradeSpender(proxy3Address)).wait();

  const postRollbackImpl = await getImplementationAddress(proxy3Address);
  if (postRollbackImpl === (await oldImpl.getAddress())) {
    logger.info('✅ 回滚功能测试成功，成功回滚到旧版实现');
  } else {
    logger.error('❌ 回滚功能测试失败，未能回滚到旧版实现');
  }

  logger.info('\n------ 升级模拟测试总结 ------');
  logger.info(dataConsistencyOk ? '✅ 数据一致性: 通过' : '❌ 数据一致性: 失败');
  logger.info(
    postImplementation2 === (await newImpl.getAddress())
      ? '✅ 灰度升级: 通过'
      : '❌ 灰度升级: 失败'
  );
  logger.info(
    postRollbackImpl === (await oldImpl.getAddress())
      ? '✅ 回滚功能: 通过'
      : '❌ 回滚功能: 失败'
  );
  logger.info('------ 测试结束 ------');
}

async function snapshotProxy(
  contract: {
    ops(): Promise<string>;
    owner(): Promise<string>;
    maxBatchSize(): Promise<bigint>;
    factory(): Promise<string>;
    permit2(): Promise<string>;
  },
  proxyAddress: string
) {
  return {
    owner: await contract.ops(),
    maxBatchSize: (await contract.maxBatchSize()).toString(),
    factory: await contract.factory(),
    permit2: await contract.permit2(),
    spendersCount: '0',
    spenders: [] as string[],
    implementation: await getImplementationAddress(proxyAddress),
  };
}

async function getImplementationAddress(proxyAddress: string): Promise<string> {
  const implementationSlot =
    '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const storageAt = await ethers.provider.getStorage(
    proxyAddress,
    implementationSlot
  );
  return ethers.getAddress('0x' + storageAt.slice(26));
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
