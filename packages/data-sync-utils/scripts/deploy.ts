import hre, { network } from 'hardhat';
import type { Address, WalletClient } from 'viem';
import { formatEther, parseEther, isAddress, getAddress } from 'viem';
import fs from 'fs';
import path from 'path';
import { contractsConfig } from './contracts-config';

const DEPLOY_ARTIFACTS_DIR = path.join(__dirname, '../deployments');
const MIN_BALANCE = parseEther('0.15');
const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH = process.env.DEPLOY_LOG_PATH ?? path.join(process.cwd(), 'logs/deploy.log');

class DeploymentLogger {
  private readonly logPath: string;

  constructor(networkName: string, customPath?: string) {
    this.logPath = customPath ?? LOG_PATH;
    try {
      if (!fs.existsSync(DEPLOY_ARTIFACTS_DIR)) {
        fs.mkdirSync(DEPLOY_ARTIFACTS_DIR, { recursive: true });
      }
      const logDir = path.dirname(this.logPath);
      if (!fs.existsSync(logDir)) {
        fs.mkdirSync(logDir, { recursive: true });
      }
      fs.writeFileSync(this.logPath, `--- ${networkName} 部署开始于 ${new Date().toISOString()} ---\n`);
    } catch (err) {
      console.warn('Failed to initialize deployment log:', err);
    }
  }

  log(message: string, level: string = 'info') {
    try {
      fs.appendFileSync(this.logPath, `${new Date().toISOString()}|${level}|${message}\n`);
    } catch (err) {
      console.warn('Failed to write to log file:', err);
    }
    if (DEBUG && level === 'error') {
      console.error(message);
    } else if (VERBOSE) {
      console.warn(message);
    }
  }
}

function resolveGovernanceAddress(deployer: Address): Address {
  const raw = process.env.GOVERNANCE_ADDRESS?.replace(/['"]/g, '').trim();
  if (!raw) {
    return deployer;
  }
  if (!isAddress(raw, { strict: false })) {
    throw new Error(`GOVERNANCE_ADDRESS 不是有效地址: ${raw}`);
  }
  return getAddress(raw);
}

async function validateEnvironment(logger: DeploymentLogger) {
  const requiredVars = ['PRIVATE_KEY'];
  const missing = requiredVars.filter((v) => !process.env[v]);
  if (missing.length > 0) {
    logger.log(`缺少必要的环境变量: ${missing.join(', ')}`, 'error');
    throw new Error(`缺少环境变量: ${missing.join(', ')}`);
  }
  logger.log('环境校验通过', 'success');
}

async function checkBalance(client: WalletClient, logger: DeploymentLogger) {
  const publicClient = await hre.viem.getPublicClient();
  if (!client.account) {
    throw new Error('钱包账户未初始化');
  }
  const balance = await publicClient.getBalance({ address: client.account.address });
  if (balance < MIN_BALANCE) {
    const error = `余额不足，需要至少 ${formatEther(MIN_BALANCE)} ETH`;
    logger.log(error, 'error');
    throw new Error(error);
  }
  logger.log(`账户余额: ${formatEther(balance)} ETH`, 'info');
}

async function main() {
  await contractsConfig.initialize();
  const logger = new DeploymentLogger(network.name);

  try {
    await validateEnvironment(logger);

    const [deployer] = await hre.viem.getWalletClients();
    const deployerAddress = deployer.account?.address;
    if (!deployerAddress) {
      throw new Error('钱包账户未初始化');
    }

    const governanceAddress = resolveGovernanceAddress(deployerAddress);
    logger.log(`部署账户: ${deployerAddress}`, 'info');
    logger.log(`治理账户: ${governanceAddress}`, 'info');

    await checkBalance(deployer, logger);

    logger.log('部署基础处理模块 (EmptyLogic)...');
    const emptyLogic = await hre.viem.deployContract('EmptyLogic');
    const emptyLogicImpl = emptyLogic.address;
    logger.log(`EmptyLogic: ${emptyLogicImpl}`, 'success');

    logger.log('部署 SyncNodeFactory...');
    const factoryContract = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogicImpl,
      governanceAddress,
    ]);
    const factory = factoryContract.address;
    logger.log(`SyncNodeFactory: ${factory}`, 'success');

    const proxyAdminRaw = await factoryContract.read.proxyAdmin();
    if (typeof proxyAdminRaw !== 'string' || !isAddress(proxyAdminRaw)) {
      throw new Error(`无效的 proxyAdmin 地址: ${String(proxyAdminRaw)}`);
    }
    const proxyAdmin: Address = proxyAdminRaw;
    logger.log(`ProxyAdmin: ${proxyAdmin}`, 'success');

    await contractsConfig.updateDeploymentData({
      network: network.name,
      emptyLogicImpl,
      spenderFactory: factory,
      proxyAdmin,
      deploymentTime: new Date().toISOString(),
      deployer: deployerAddress,
      governance: governanceAddress,
      admins: [governanceAddress],
      upgraders: [governanceAddress],
    });

    logger.log('部署信息已保存', 'success');
    logger.log('初始化完成', 'success');
  } catch (error: unknown) {
    logger.log(
      `初始化过程中发生错误: ${error instanceof Error ? error.message : String(error)}`,
      'error',
    );
    process.exitCode = 1;
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('部署失败:', error);
    process.exit(1);
  });
