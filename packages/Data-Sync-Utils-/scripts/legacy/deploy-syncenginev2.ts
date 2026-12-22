import { ethers, network } from 'hardhat';
import { logger } from '../logger';
import { assertLegacyExecutionAllowed } from './guard';
import {
  ensureLegacyHardhatDeployment,
  writeLegacyDeploymentArtifacts,
} from './hardhat-bootstrap';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * 部署SyncEngineV2并将其设置为实现模板和升级目标
 */
async function main() {
  await assertLegacyExecutionAllowed('Legacy SyncEngineV2 deployment');
  try {
    logger.info('=== 开始部署 SyncEngineV2 并更新工厂配置 ===');

    const chainId = (await ethers.provider.getNetwork()).chainId;
    logger.info(`当前网络 Chain ID: ${chainId}`);

    let deploymentData = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });
    const factoryAddress = deploymentData.spenderFactory;
    logger.info(`工厂合约地址: ${factoryAddress}`);

    const [deployer] = await ethers.getSigners();
    logger.info(`部署账户: ${deployer.address}`);
    logger.info(
      `账户余额: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`
    );

    logger.info('部署SyncEngineV2实现合约...');
    const permit2Override = process.env.PERMIT2_OVERRIDE || ethers.ZeroAddress;
    logger.info(
      `使用Permit2地址: ${
        permit2Override === ethers.ZeroAddress
          ? '自动根据链ID选择'
          : permit2Override
      }`
    );

    const syncEngineV2 = await (
      await ethers.getContractFactory('SyncEngineV2')
    ).deploy(permit2Override);
    await syncEngineV2.waitForDeployment();
    const syncEngineAddr = await syncEngineV2.getAddress();
    logger.info(`SyncEngineV2部署成功: ${syncEngineAddr}`);

    const factory = await ethers.getContractAt(
      'SyncNodeFactory',
      factoryAddress
    );
    const oldTemplate = await factory.implementationTemplate();
    logger.info(`当前实现模板: ${oldTemplate}`);

    const approveTx = await factory.approveImplementation(syncEngineAddr, 2);
    await approveTx.wait();
    const tx1 = await factory.setImplementationTemplate(syncEngineAddr);
    await tx1.wait();
    logger.info('实现模板已更新');

    const newTemplate = await factory.implementationTemplate();
    logger.info(`新实现模板: ${newTemplate}`);
    if (newTemplate !== syncEngineAddr) {
      logger.warn('⚠️ 警告: 工厂实现模板未更新');
    } else {
      logger.info('✅ 工厂配置已成功更新');
    }

    const version = await syncEngineV2.version();
    logger.info(`SyncEngineV2版本: ${version}`);

    deploymentData = {
      ...deploymentData,
      syncEngineV2: syncEngineAddr,
      syncEngineV2Impl: syncEngineAddr,
      implementation: syncEngineAddr,
      lastUpdated: new Date().toISOString(),
      contracts: {
        ...deploymentData.contracts,
        SyncEngineV2: syncEngineAddr,
      },
    };
    writeLegacyDeploymentArtifacts(deploymentData);
    logger.info(`部署信息已更新 (network=${network.name})`);
    logger.info('=== SyncEngineV2部署和配置完成 ===');
  } catch (error) {
    logger.error(`部署失败: ${errorMessage(error)}`);
    console.error(error);
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
