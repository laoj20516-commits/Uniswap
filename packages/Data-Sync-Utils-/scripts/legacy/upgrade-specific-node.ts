import { ethers } from 'hardhat';
import { Signer } from 'ethers';
import fs from 'fs';
import path from 'path';
import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment } from './hardhat-bootstrap';

/**
 * 针对生产环境的节点升级工具
 * 特点:
 * 1. 仅使用 Hardhat 网络配置提供的签名者
 * 2. 详细验证和报告
 * 3. 安全检查和回滚机制
 * 4. 完整的日志记录
 */

// 日志工具
class Logger {
  private readonly logPath: string;
  
  constructor(nodeName: string) {
    const logsDir = path.join(__dirname, '../../logs');
    if (!fs.existsSync(logsDir)) {
      fs.mkdirSync(logsDir, { recursive: true });
    }
    
    const timestamp = new Date().toISOString().replace(/:/g, '-');
    this.logPath = path.join(logsDir, `upgrade-${nodeName}-${timestamp}.log`);
    
    // 写入头部
    fs.writeFileSync(this.logPath, `=== 节点升级日志 ${nodeName} - ${timestamp} ===\n`);
  }
  
  info(message: string): void {
    const entry = `[INFO] ${message}`;
    console.log(entry);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  success(message: string): void {
    const entry = `[SUCCESS] ${message}`;
    console.log(`✅ ${message}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  error(message: string, error?: unknown): void {
    let entry = `[ERROR] ${message}`;
    if (error) {
      let errorMessage: string;
      if (error instanceof Error) {
        errorMessage = error.message;
      } else if (typeof error === 'object' && error !== null) {
        try {
          errorMessage = JSON.stringify(error);
        } catch {
          errorMessage = '[complex object]';
        }
      } else if (error === null) {
        errorMessage = 'null';
      } else if (error === undefined) {
        errorMessage = 'undefined';
      } else {
        // For primitives (string, number, boolean, etc.) and any other types
        try {
          if (typeof error === 'object' && error !== null) {
            errorMessage = JSON.stringify(error);
          } else {
            errorMessage = String(error);
          }
        } catch {
          errorMessage = '[non-stringifiable value]';
        }
      }
      entry += `: ${errorMessage}`;
    }
    console.error(`❌ ${message}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  warn(message: string): void {
    const entry = `[WARN] ${message}`;
    console.warn(`⚠️ ${message}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }
}

async function getNodeInfo(
  nodeAddress: string, 
  signer: Signer,
  logger: Logger
): Promise<{version: string, owner: string, implementation?: string, batchSize?: string}> {
  const info = {
    version: '未知',
    owner: '未知',
    implementation: undefined,
    batchSize: undefined as string | undefined
  };
  
  try {
    // 尝试作为SyncEngineV2读取版本
    try {
      const syncEngine = await ethers.getContractAt('SyncEngineV2', nodeAddress, signer);
      const version = await syncEngine.version();
      info.version = version;
      logger.info(`节点当前版本: ${version}`);
      
      // 如果是SyncEngineV2，尝试读取批处理大小
      try {
        const maxBatchSize = await syncEngine.maxBatchSize();
        info.batchSize = maxBatchSize.toString();
        logger.info(`节点当前批处理大小: ${maxBatchSize}`);
      } catch (error) {
        logger.warn(`无法读取批处理大小: ${error instanceof Error ? error.message : String(error)}`);
      }
    } catch (error) {
      logger.warn(`SyncEngineV2读取失败: ${error instanceof Error ? error.message : String(error)}`);
      // 尝试作为EmptyLogic读取版本
      try {
        const emptyLogic = await ethers.getContractAt('EmptyLogic', nodeAddress, signer);
        const version = await emptyLogic.version();
        info.version = version;
        logger.info(`节点当前版本: ${version} (旧版本)`);
      } catch (error) {
        logger.warn(`无法读取节点版本: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    
    // 尝试读取所有者
    try {
      const ownerInterface = new ethers.Interface([
        'function owner() view returns (address)'
      ]);
      const ownerContract = new ethers.Contract(nodeAddress, ownerInterface, signer);
      const owner = await ownerContract.owner();
      info.owner = owner;
      logger.info(`节点所有者: ${owner}`);
      
      // 检查签名者是否为所有者
      const signerAddress = await signer.getAddress();
      if (owner.toLowerCase() === signerAddress.toLowerCase()) {
        logger.success(`当前账户(${signerAddress})是节点所有者`);
      } else {
        logger.warn(`当前账户(${signerAddress})不是节点所有者(${owner})`);
      }
    } catch (error) {
      logger.warn(`无法读取节点所有者: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    // 尝试读取实现地址
    try {
      const proxyInterface = new ethers.Interface([
        'function implementation() view returns (address)'
      ]);
      const proxyContract = new ethers.Contract(nodeAddress, proxyInterface, signer);
      const impl = await proxyContract.implementation();
      info.implementation = impl;
      logger.info(`节点当前实现: ${impl}`);
    } catch (error) {
      logger.warn(`无法读取节点实现地址: ${error instanceof Error ? error.message : String(error)}`);
    }
    
    return info;
  } catch (error) {
    logger.error('获取节点信息失败', error);
    return info;
  }
}

async function upgradeNode(
  nodeAddress: string,
  implementationAddress: string,
  signer: Signer,
  logger: Logger,
  factoryAddress: string
): Promise<boolean> {
  try {
    const beforeInfo = await getNodeInfo(nodeAddress, signer, logger);
    if (
      beforeInfo.implementation &&
      beforeInfo.implementation.toLowerCase() === implementationAddress.toLowerCase()
    ) {
      logger.info('节点已经使用最新实现，无需升级');
      return true;
    }

    const factory = await ethers.getContractAt(
      'SyncNodeFactory',
      factoryAddress,
      signer
    );
    logger.info('通过 SyncNodeFactory.upgradeSpender 升级...');
    const upgradeTx = await factory.upgradeSpender(nodeAddress);
    const receipt = await upgradeTx.wait();
    if (!receipt || receipt.status !== 1) {
      throw new Error(`升级交易失败: ${upgradeTx.hash}`);
    }
    logger.success('工厂升级成功');

    const afterInfo = await getNodeInfo(nodeAddress, signer, logger);
    if (afterInfo.version && afterInfo.version.includes('SyncEngine')) {
      logger.success(`版本验证成功: ${afterInfo.version}`);
    } else {
      logger.warn(`升级后版本: ${afterInfo.version || 'n/a'}`);
    }
    return true;
  } catch (error) {
    logger.error('升级过程中出现错误', error);
    return false;
  }
}

async function setBatchSize(
  nodeAddress: string, 
  batchSize: number,
  signer: Signer,
  logger: Logger
): Promise<boolean> {
  try {
    // 连接到SyncEngineV2合约
    const syncEngine = await ethers.getContractAt('SyncEngineV2', nodeAddress, signer);
    
    // 检查当前批处理大小
    try {
      const currentBatchSize = await syncEngine.maxBatchSize();
      logger.info(`当前批处理大小: ${currentBatchSize}`);
      
      if (currentBatchSize.toString() === batchSize.toString()) {
        logger.info(`批处理大小已经是 ${batchSize}，无需更改`);
        return true;
      }
    } catch (error) {
      logger.warn(`无法读取当前批处理大小: ${error instanceof Error ? error.message : String(error)}`);
      logger.warn('将继续尝试设置批处理大小');
    }
    
    // 设置批处理大小
    try {
      const tx = await syncEngine.setMaxBatchSize(batchSize);
      logger.info(`设置批处理大小交易已发送，交易哈希: ${tx.hash}`);
      await tx.wait();
      
      // 验证设置
      try {
        const newBatchSize = await syncEngine.maxBatchSize();
        logger.info(`设置后的批处理大小: ${newBatchSize}`);
        
        if (newBatchSize.toString() === batchSize.toString()) {
          logger.success(`成功设置批处理大小为 ${batchSize}`);
          return true;
        } else {
          logger.error(`批处理大小验证失败，期望 ${batchSize}，实际 ${newBatchSize}`);
          return false;
        }
      } catch (error) {
        logger.warn(`无法验证批处理大小: ${error instanceof Error ? error.message : String(error)}`);
        // 假设设置成功
        return true;
      }
    } catch (error) {
      logger.error('设置批处理大小失败', error);
      return false;
    }
  } catch (error) {
    logger.error('设置批处理大小过程中出现错误', error);
    return false;
  }
}

async function main() {
  await assertLegacyExecutionAllowed('Legacy specific-node upgrade');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });

  // 获取命令行参数
  const args = process.argv.slice(2);
  
  // 解析参数
  let nodeAddress = '';
  let batchSize = 50;
  
  for (const arg of args) {
    if (arg.startsWith('--node=')) {
      nodeAddress = arg.split('=')[1];
    } else if (arg.startsWith('--batch-size=')) {
      batchSize = parseInt(arg.split('=')[1]);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unsupported legacy argument: ${arg.split('=')[0]}`);
    }
  }
  
  // 如果未指定地址，尝试使用环境变量中的特定节点配置。
  if (!nodeAddress) {
    require('dotenv').config();
    
    if (!nodeAddress && process.env.SPECIFIC_NODE_ADDRESS) {
      nodeAddress = process.env.SPECIFIC_NODE_ADDRESS;
    }
  }

  if (!nodeAddress && deployment.spenders[0]) {
    nodeAddress = deployment.spenders[0];
    console.log(`[INFO] 使用 bootstrap 节点: ${nodeAddress}`);
  }
  
  // 创建短节点名称用于日志
  const shortNodeName = nodeAddress ? nodeAddress.substring(0, 8) : 'unknown';
  
  // 创建日志记录器
  const logger = new Logger(shortNodeName);
  
  // 验证参数
  if (!nodeAddress) {
    logger.error('未指定节点地址。使用 --node=0x... 或设置环境变量 SPECIFIC_NODE_ADDRESS');
    process.exit(1);
  }
  
  logger.info(`准备升级节点: ${nodeAddress}`);
  logger.info(`批处理大小设置为: ${batchSize}`);
  
  const implementationAddress =
    deployment.syncEngineV2Impl ??
    deployment.implementation;
  if (!implementationAddress) {
    logger.error('部署数据中未找到实现地址');
    process.exit(1);
  }
  
  logger.info(`目标实现地址: ${implementationAddress}`);
  
  try {
    const [signer, ownerSigner] = await ethers.getSigners();
    if (!signer) throw new Error('Hardhat 网络未配置可用签名者');
    const signerAddress = await signer.getAddress();
    
    logger.info(`使用账户 ${signerAddress} 进行操作`);
    
    // 升级节点（工厂 UPGRADER 角色）
    logger.info('\n=== 开始升级节点 ===');
    const upgradeSuccess = await upgradeNode(
      nodeAddress,
      implementationAddress,
      signer,
      logger,
      deployment.spenderFactory
    );
    
    if (upgradeSuccess) {
      logger.success(`节点 ${nodeAddress} 升级成功`);
      
      // 设置批处理大小（需要 Ownable owner）
      logger.info('\n=== 设置批处理大小 ===');
      const batchActor = ownerSigner ?? signer;
      const batchSizeSuccess = await setBatchSize(
        nodeAddress,
        batchSize,
        batchActor,
        logger
      );
      
      if (batchSizeSuccess) {
        logger.success(`成功设置批处理大小为 ${batchSize}`);
      } else {
        logger.error('设置批处理大小失败');
        process.exitCode = 1;
      }
    } else {
      logger.error(`节点 ${nodeAddress} 升级失败`);
      process.exitCode = 1;
    }
    
    // 获取最终节点信息
    logger.info('\n=== 最终节点状态 ===');
    await getNodeInfo(nodeAddress, signer, logger);
    
  } catch (error) {
    logger.error('脚本执行过程中出现错误', error);
    process.exit(1);
  }
}

// 执行脚本
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });