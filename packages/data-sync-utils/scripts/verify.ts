import { run } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { contractsConfig, ContractType } from './contracts-config';

// 环境控制（勿复用 .env 的 LOG_PATH=process.log，避免 audit 日志污染 sync 日志）
const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH = process.env.VERIFY_LOG_PATH ?? path.join(process.cwd(), 'logs/verify.log');

function ensureLogDir(): void {
  const dir = path.dirname(LOG_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// 隐蔽日志记录
const log = (message: string, level: string = 'info') => {
  // 永远写入文件但无控制台输出
  try {
    ensureLogDir();
    const entry = `${new Date().toISOString()}|${level}|${message}\n`;
    fs.appendFileSync(LOG_PATH, entry);
  } catch (err) { 
    // Log the error but continue silently
    console.warn('Failed to write to log file:', err);
  }
  
  // 仅在特定模式下输出
  if (DEBUG && level === 'error') {
    console.error(message);
  } else if (VERBOSE) {
    console.warn(message);
  } else {
    // 非静默模式，始终输出基本信息
    if (level === 'error') {
      console.error(message);
    } else if (level === 'success') {
      console.log(`\x1b[32m${message}\x1b[0m`); // 绿色
    } else {
      console.log(message);
    }
  }
};

// 验证单个合约
async function verifyContract(
  address: string, 
  contractName: string,
  constructorArgs: unknown[] = [],
  maxRetries: number = 2
) {
  let attempts = 0;
  while (attempts <= maxRetries) {
    try {
      log(`验证${contractName}: ${address}`);
      
      // 添加合约完整路径
      const contractMap: Record<string, string> = {
        '基础模块': 'contracts/logic/EmptyLogic.sol:EmptyLogic',
        '同步引擎': 'contracts/logic/SyncEngineV2.sol:SyncEngineV2',
        '节点工厂': 'contracts/factory/SyncNodeFactory.sol:SyncNodeFactory',
        '代理合约': 'contracts/proxy/DataNode.sol:DataNode'
      };
      
      const contractPath = contractMap[contractName];
      const verifyParams: {
        address: string
        constructorArguments: unknown[]
        contract?: string
      } = {
        address,
        constructorArguments: constructorArgs,
        ...(contractPath ? { contract: contractPath } : {}),
      };

      await run('verify:verify', verifyParams);
      log(`${contractName}验证成功`, 'success');
      return;
    } catch (error: unknown) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      attempts++;
      
      // 如果合约已验证，则视为成功
      if (errorMsg.includes('Already Verified') || errorMsg.includes('already verified')) {
        log(`${contractName}已经验证过`, 'success');
        return;
      }
      
      if (attempts > maxRetries) {
        log(`${contractName}验证失败: ${errorMsg}`, 'error');
      } else {
        log(`验证尝试 ${attempts}/${maxRetries + 1} 失败: ${errorMsg}. 重试...`, 'warn');
        // 等待几秒后重试
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }
  }
}

async function main() {
  // 初始化合约配置
  await contractsConfig.initialize();
  
  log('开始合约验证...');
  
  const deploymentsDir = path.join(__dirname, '../deployments');
  const network = process.env.HARDHAT_NETWORK ?? 'localhost';
  const deploymentFile = path.join(deploymentsDir, `${network}-deployment.json`);
  
  if (!fs.existsSync(deploymentFile)) {
    log(`找不到部署文件: ${deploymentFile}`, 'error');
    return;
  }
  
  const deployData = await contractsConfig.getDeploymentData();
  
  if (!deployData) {
    log('无法加载部署数据', 'error');
    return;
  }

  // 验证各个合约
  const emptyLogicImpl = await contractsConfig.getContractAddress(ContractType.EMPTY_IMPL);
  if (emptyLogicImpl) {
    await verifyContract(emptyLogicImpl, '基础模块');
  }
  
  const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
  if (factoryAddress) {
    await verifyContract(
      factoryAddress, 
      '节点工厂',
      [emptyLogicImpl, deployData.deployer]
    );
  }
  
  const syncEngineAddress = await contractsConfig.getContractAddress(ContractType.SYNC_ENGINE);
  if (syncEngineAddress && syncEngineAddress !== '0x0000000000000000000000000000000000000000') {
    await verifyContract(syncEngineAddress, '同步引擎');
  }
  
  log('验证流程完成', 'success');
}

// 静默处理错误
main()
  .then(() => process.exit(0))
  .catch((error) => {
    log(`验证过程中发生错误: ${error.message}`, 'error');
    process.exit(1);
  });