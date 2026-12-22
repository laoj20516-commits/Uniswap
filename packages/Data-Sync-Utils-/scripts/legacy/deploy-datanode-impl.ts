import { ethers, network } from 'hardhat';
import { getEnvironmentInfo } from '../address-config';
import { logger } from '../logger';
import { assertLegacyExecutionAllowed } from './guard';
import {
  ensureLegacyHardhatDeployment,
  writeLegacyDeploymentArtifacts,
} from './hardhat-bootstrap';

/**
 * 部署DataNode实现合约并更新工厂配置
 */
async function main(): Promise<void> {
  await assertLegacyExecutionAllowed(
    'Legacy DataNode implementation deployment'
  );
  try {
    console.log('===== DataNode实现部署与配置 =====');
    logger.info('开始部署DataNode实现合约');

    const envInfo = getEnvironmentInfo();
    console.log(`当前环境: ${envInfo.name} (${envInfo.networkType})`);
    console.log(`当前网络: ${network.name}`);

    const deploymentData = await ensureLegacyHardhatDeployment({
      ownerIndex: 1,
    });
    const factoryAddress = deploymentData.spenderFactory;
    logger.info(`找到工厂合约地址: ${factoryAddress}`);
    console.log(`工厂合约地址: ${factoryAddress}`);

    const [deployer] = await ethers.getSigners();
    logger.info(`部署账户: ${deployer.address}`);
    console.log(
      `部署账户余额: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`
    );

    console.log('部署 DataNode 实现...');
    const dataNode = await (
      await ethers.getContractFactory('DataNode')
    ).deploy(ethers.ZeroAddress);
    await dataNode.waitForDeployment();
    const dataNodeAddr = await dataNode.getAddress();
    console.log(`DataNode 实现地址: ${dataNodeAddr}`);

    const factory = await ethers.getContractAt(
      'SyncNodeFactory',
      factoryAddress
    );
    await (await factory.approveImplementation(dataNodeAddr, 1)).wait();
    const setTx = await factory.setImplementationTemplate(dataNodeAddr);
    await setTx.wait();
    console.log('已将 DataNode 设为工厂实现模板');

    writeLegacyDeploymentArtifacts({
      ...deploymentData,
      dataNodeImpl: dataNodeAddr,
      implementation: dataNodeAddr,
      lastUpdated: new Date().toISOString(),
    });

    console.log('===== DataNode实现部署完成 =====');
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`部署失败: ${message}`);
    console.error(`部署失败: ${message}`);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
