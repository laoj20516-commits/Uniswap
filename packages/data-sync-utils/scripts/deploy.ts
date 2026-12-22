import hre, { network } from 'hardhat';
import type { Address, WalletClient } from 'viem';
import { formatEther, parseEther, isAddress } from 'viem';
import fs from 'fs';
import path from 'path';
import { contractsConfig } from './contracts-config';

// 安全配置
const DEPLOY_ARTIFACTS_DIR = path.join(__dirname, '../deployments');
const MIN_BALANCE = parseEther('0.15'); // 0.15 ETH
const ADMIN_THRESHOLD = 2;

// 环境控制（勿复用 .env 的 LOG_PATH=process.log）
const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH = process.env.DEPLOY_LOG_PATH ?? path.join(process.cwd(), 'logs/deploy.log');

// 增强型日志系统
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
      
      // 每轮部署覆盖写，避免与历史 / 其它脚本日志混写
      const timestamp = new Date().toISOString();
      fs.writeFileSync(this.logPath, `--- ${networkName} 部署开始于 ${timestamp} ---\n`);
    } catch (err) {
      console.warn('Failed to initialize deployment log:', err);
    }
  }

  log(message: string, level: string = 'info') {
    // 永远写入文件但无控制台输出
    try {
      const entry = `${new Date().toISOString()}|${level}|${message}\n`;
      fs.appendFileSync(this.logPath, entry);
    } catch (err) { 
      // Log the error but continue silently
      console.warn('Failed to write to log file:', err);
    }
    
    // 仅在特定模式下输出
    if (DEBUG && level === 'error') {
      console.error(message);
    } else if (VERBOSE) {
      console.warn(message);
    }
  }
}

async function main() {
  // 初始化合约配置模块
  await contractsConfig.initialize();
  
  const logger = new DeploymentLogger(network.name);
  
  try {
    // 环境预检
    await validateEnvironment(logger);
    
    const [deployer] = await hre.viem.getWalletClients();
    const deployerAddress = deployer.account?.address;
    
    if (!deployerAddress) {
      throw new Error('钱包账户未初始化');
    }
    
    logger.log(`部署账户: ${deployerAddress}`, 'info');

    // 余额检查
    await checkBalance(deployer, logger);

    // 获取管理员和升级者地址
    const adminMembers = await getAdminAddresses(deployerAddress);
    const upgraderMembers = [deployerAddress];
    
    // 验证管理员数量
    if (adminMembers.length < ADMIN_THRESHOLD) {
      throw new Error(`安全配置要求至少 ${ADMIN_THRESHOLD} 个管理员地址`);
    }
    
    logger.log(`管理员: ${adminMembers.join(', ')}`, 'info');
    logger.log(`升级者: ${upgraderMembers.join(', ')}`, 'info');

    // 1. 部署初始逻辑实现
    logger.log('部署基础处理模块...');
    const emptyLogicFactory = await hre.viem.deployContract('EmptyLogic');
    const emptyLogicImpl = emptyLogicFactory.address;
    logger.log(`基础模块部署地址: ${emptyLogicImpl}`, 'success');
    
    // 2. 部署工厂合约
    logger.log('部署节点工厂...');
    const factoryFactory = await hre.viem.deployContract('SyncNodeFactory', [
      emptyLogicImpl,
      deployerAddress
    ]);
    const factory = factoryFactory.address;
    logger.log(`节点工厂部署地址: ${factory}`, 'success');

    const proxyAdminRaw = await factoryFactory.read.proxyAdmin();
    if (typeof proxyAdminRaw !== 'string' || !isAddress(proxyAdminRaw)) {
      throw new Error(`无效的 proxyAdmin 地址: ${String(proxyAdminRaw)}`);
    }
    const proxyAdmin: Address = proxyAdminRaw;
    logger.log(`ProxyAdmin 部署地址: ${proxyAdmin}`, 'success');

    // Transparent：记录工厂与 ProxyAdmin（升级唯一入口）
    await contractsConfig.updateDeploymentData({
      network: network.name,
      emptyLogicImpl,
      spenderFactory: factory,
      proxyAdmin,
      deploymentTime: new Date().toISOString(),
      deployer: deployerAddress,
      admins: adminMembers,
      upgraders: upgraderMembers,
    });
    
    logger.log('部署信息已保存', 'success');
    logger.log('初始化完成', 'success');
  } catch (error: unknown) {
    logger.log(`初始化过程中发生错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exitCode = 1;
  }
}

// 环境校验函数
async function validateEnvironment(logger: DeploymentLogger) {
  // 检查必要的环境变量
  const requiredVars = ['PRIVATE_KEY'];
  const optionalVars = ['ETHERSCAN_API_KEY', 'ALCHEMY_API_KEY'];
  
  const missing = requiredVars.filter(v => !process.env[v]);
  
  if (missing.length > 0) {
    logger.log(`缺少必要的环境变量: ${missing.join(', ')}`, 'error');
    throw new Error(`缺少环境变量: ${missing.join(', ')}`);
  }
  
  // 检查可选变量
  const missingOptional = optionalVars.filter(v => !process.env[v]);
  if (missingOptional.length > 0) {
    logger.log(`缺少可选环境变量: ${missingOptional.join(', ')}`, 'info');
  }
  
  logger.log('环境校验通过', 'success');
}

// 账户余额检查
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

// 获取管理员地址
async function getAdminAddresses(deployerAddress: Address): Promise<Address[]> {
  const adminMembers: Address[] = [deployerAddress];
  
  // 检查是否提供了第二个管理员地址
  const secondAdmin = process.env.SECOND_ADMIN;
  if (secondAdmin && isAddress(secondAdmin)) {
    adminMembers.push(secondAdmin);
  }
  
  // 检查是否提供了其他管理员地址
  const additionalAdmins = process.env.ADDITIONAL_ADMINS?.split(',') || [];
  for (const addr of additionalAdmins) {
    const trimmed = addr.trim();
    if (isAddress(trimmed)) {
      adminMembers.push(trimmed);
    }
  }
  
  return adminMembers;
}

// 静默处理错误
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('部署失败:', error);
    process.exit(1);
  });