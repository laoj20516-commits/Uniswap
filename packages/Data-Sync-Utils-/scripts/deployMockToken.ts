/* eslint-disable no-console */
import { HardhatRuntimeEnvironment } from 'hardhat/types';
import { getLogger } from '../utils/logger';
import { loadDeployments } from '../utils/deployments';
import * as fs from 'fs';
import * as path from 'path';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

declare const hre: HardhatRuntimeEnvironment;
const { ethers } = hre;

const logger = getLogger('deployMockToken');

async function main() {
  try {
    await assertHardhatLocalWriteOnly('Mock token deployment');
    // 获取部署信息
    const deployments = loadDeployments();
    if (!deployments) {
      throw new Error('未找到部署信息');
    }

    // 部署 MockToken 合约
    logger.info('开始部署 MockToken 合约...');
    const MockTokenFactory = await ethers.getContractFactory('MockToken');
    const MockToken = await MockTokenFactory.deploy();
    await MockToken.waitForDeployment();
    logger.success(`MockToken 合约已部署到: ${await MockToken.getAddress()}`);

    // 更新部署信息
    const updatedDeployments = {
      ...deployments,
      mockToken: await MockToken.getAddress()
    };

    // 保存部署信息
    const deploymentsPath = path.join(process.cwd(), 'deployments', `${hre.network.name}-deployment.json`);
    fs.writeFileSync(deploymentsPath, JSON.stringify(updatedDeployments, null, 2));
    logger.success('部署信息已更新');

    return await MockToken.getAddress();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error(`部署失败: ${errorMessage}`);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });