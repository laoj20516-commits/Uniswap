import { ethers, network } from 'hardhat';
import { Interface, Signer } from 'ethers';
import fs from 'fs';
import path from 'path';
import { getActiveEnvironment } from '../address-config';
import { assertLegacyExecutionAllowed } from './guard';
import { ensureLegacyHardhatDeployment, writeLegacyDeploymentArtifacts } from './hardhat-bootstrap';

type HardhatSigner = Signer;
// 日志工具类
class FileLogger {
  private logPath: string;

  constructor(logPath: string, networkName: string) {
    this.logPath = logPath;
    const logHeader = `--- ${networkName} 批量升级开始于 ${new Date().toISOString()} ---\n`;
    
    // 确保日志目录存在
    const logDir = path.dirname(logPath);
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }
    
    // 写入日志头
    fs.appendFileSync(this.logPath, logHeader);
  }

  info(message: string): void {
    const entry = `${new Date().toISOString()}|info|${message}`;
    console.log(entry);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  success(message: string): void {
    const entry = `${new Date().toISOString()}|success|${message}`;
    console.log(`✅ ${message}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  error(message: string, error?: unknown): void {
    let errorMsg = message;
    if (error) {
      errorMsg += `: ${error instanceof Error ? error.message : String(error)}`;
    }
    const entry = `${new Date().toISOString()}|error|${errorMsg}`;
    console.error(`❌ ${errorMsg}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }

  warn(message: string): void {
    const entry = `${new Date().toISOString()}|warn|${message}`;
    console.warn(`⚠️ ${message}`);
    fs.appendFileSync(this.logPath, entry + '\n');
  }
}

// 从环境变量或命令行参数获取批处理大小
function getBatchSize(): number {
  // 从环境变量获取
  if (process.env.BATCH_SIZE && !isNaN(parseInt(process.env.BATCH_SIZE))) {
    const size = parseInt(process.env.BATCH_SIZE);
    console.log(`从环境变量获取批处理大小: ${size}`);
    return size;
  }
  
  // 从命令行参数获取
  const batchSizeArg = process.argv.find(arg => arg.startsWith('--batch-size='));
  if (batchSizeArg) {
    const size = parseInt(batchSizeArg.split('=')[1]);
    if (!isNaN(size)) {
      console.log(`从命令行参数获取批处理大小: ${size}`);
      return size;
    }
  }
  
  // 默认值
  const defaultSize = 50; // 这与SyncEngineV2合约中的默认值匹配
  console.log(`未找到批处理大小设置，使用默认值: ${defaultSize} (与合约默认值相同)`);
  return defaultSize;
}

// 使用工厂合约的upgradeAllSpenders方法进行批量升级
async function upgradeAllWithFactory(
  factoryAddress: string,
  implementationAddress: string,
  signer: HardhatSigner,
  logger: FileLogger
): Promise<boolean> {
  logger.info(`尝试使用工厂合约(${factoryAddress})的upgradeAllSpenders方法进行批量升级`);
  
  try {
    // 连接到工厂合约
    const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress, signer);
    
    // 检查当前默认升级目标
    try {
      const currentTarget = await factory.implementationTemplate();
      logger.info(`当前默认升级目标: ${currentTarget}`);
      
      if (currentTarget.toLowerCase() !== implementationAddress.toLowerCase()) {
        // 审批并设置默认升级目标
        logger.info(`审批并设置默认升级目标为: ${implementationAddress}`);
        const approveTx = await factory.approveImplementation(implementationAddress, 2);
        logger.info(`approveImplementation 交易已发送，哈希: ${approveTx.hash}`);
        await approveTx.wait();
        const setTx = await factory.setImplementationTemplate(implementationAddress);
        logger.info(`设置默认升级目标交易已发送，哈希: ${setTx.hash}`);
        await setTx.wait();
        logger.success('已成功设置默认升级目标');
      } else {
        logger.info(`默认升级目标已经是 ${implementationAddress}，无需修改`);
      }
    } catch (error) {
      logger.error('检查/设置默认升级目标失败', error);
      return false;
    }
    
    // 执行批量升级
    try {
      logger.info('执行批量升级操作...');
      const upgradeTx = await factory.batchUpgradeAllSpenders();
      logger.info(`批量升级交易已发送，哈希: ${upgradeTx.hash}`);
      await upgradeTx.wait();
      logger.success('已成功执行批量升级');
      return true;
    } catch (error: unknown) {
      if (error instanceof Error && error.message.includes('SameImplementation')) {
        logger.info('所有代理已经使用最新实现，无需升级');
        return true;
      }
      
      logger.error('批量升级失败', error);
      return false;
    }
  } catch (error) {
    logger.error('通过工厂合约升级失败', error);
    return false;
  }
}

// 使用工厂合约的upgradeSpender方法逐个升级节点
async function upgradeNodesWithFactory(
  factoryAddress: string,
  spenders: string[],
  implementationAddress: string,
  signer: HardhatSigner,
  logger: FileLogger
): Promise<{success: string[], failed: string[]}> {
  const successList: string[] = [];
  const failedList: string[] = [];
  
  logger.info(`尝试使用工厂合约(${factoryAddress})的upgradeSpender方法逐个升级节点`);
  
  try {
    // 连接到工厂合约
    const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress, signer);
    
    // 检查当前默认升级目标
    try {
      const currentTarget = await factory.implementationTemplate();
      logger.info(`当前默认升级目标: ${currentTarget}`);
      
      if (currentTarget.toLowerCase() !== implementationAddress.toLowerCase()) {
        // 审批并设置默认升级目标
        logger.info(`审批并设置默认升级目标为: ${implementationAddress}`);
        const approveTx = await factory.approveImplementation(implementationAddress, 2);
        logger.info(`approveImplementation 交易已发送，哈希: ${approveTx.hash}`);
        await approveTx.wait();
        const setTx = await factory.setImplementationTemplate(implementationAddress);
        logger.info(`设置默认升级目标交易已发送，哈希: ${setTx.hash}`);
        await setTx.wait();
        logger.success('已成功设置默认升级目标');
      } else {
        logger.info(`默认升级目标已经是 ${implementationAddress}，无需修改`);
      }
    } catch (error) {
      logger.error('检查/设置默认升级目标失败', error);
      return {success: [], failed: spenders};
    }
    
    // 逐个升级节点
    for (const spender of spenders) {
      try {
        logger.info(`尝试升级节点: ${spender}`);
        const upgradeTx = await factory.upgradeSpender(spender);
        logger.info(`升级交易已发送，哈希: ${upgradeTx.hash}`);
        await upgradeTx.wait();
        logger.success(`成功升级节点: ${spender}`);
        successList.push(spender);
      } catch (error: unknown) {
        if (error instanceof Error && error.message.includes('SameImplementation')) {
          logger.info(`节点 ${spender} 已经使用最新实现，无需升级`);
          successList.push(spender);
        } else {
          logger.error(`升级节点 ${spender} 失败`, error);
          failedList.push(spender);
        }
      }
    }
    
    return {success: successList, failed: failedList};
  } catch (error) {
    logger.error('通过工厂合约升级失败', error);
    return {success: [], failed: spenders};
  }
}

// 直接与代理合约交互来升级节点
async function upgradeDirectly(
  nodeAddress: string,
  implementationAddress: string,
  signer: HardhatSigner
): Promise<boolean> {
  try {
    // 创建代理合约接口
    const proxyInterface = Interface.from([
      'function upgradeTo(address newImplementation) external',
      'function upgradeToAndCall(address newImplementation, bytes memory data) external payable'
    ]);

    // 创建代理合约实例
    const proxyContract = new ethers.Contract(
      nodeAddress,
      proxyInterface,
      signer
    );

    // 尝试升级
    const tx = await proxyContract.upgradeTo(implementationAddress);
    await tx.wait();

    return true;
  } catch (error) {
    if (error instanceof Error) {
      console.error(`升级失败: ${error.message}`);
    } else {
      console.error(`升级失败: ${String(error)}`);
    }
    return false;
  }
}

// 设置节点的批处理大小
async function setBatchSize(
  nodeAddress: string, 
  batchSize: number, 
  defaultBatchSize: number,
  signer: HardhatSigner,
  logger: FileLogger
): Promise<boolean> {
  logger.info(`检查节点 ${nodeAddress} 的批处理大小`);
  
  try {
    // 连接到SyncEngineV2合约
    const syncEngine = await ethers.getContractAt('SyncEngineV2', nodeAddress, signer);
    
    // 检查当前批处理大小
    try {
      const currentBatchSize = await syncEngine.maxBatchSize();
      logger.info(`节点 ${nodeAddress} 当前批处理大小: ${currentBatchSize}`);
      
      // 如果当前批处理大小是默认值(50)，且用户也想设置为50，则跳过
      if (currentBatchSize.toString() === defaultBatchSize.toString() && 
          batchSize === defaultBatchSize) {
        logger.info(`节点 ${nodeAddress} 批处理大小已是默认值 ${defaultBatchSize}，无需修改`);
        return true;
      }
      
      // 如果已经是目标批处理大小，也跳过
      if (currentBatchSize.toString() === batchSize.toString()) {
        logger.info(`节点 ${nodeAddress} 批处理大小已是 ${batchSize}，无需更改`);
        return true;
      }
      
      // 只有当需要设置的批处理大小与当前值不同时才设置
      logger.info(`节点 ${nodeAddress} 批处理大小需要从 ${currentBatchSize} 调整为 ${batchSize}`);
    } catch (error) {
      logger.warn(`无法读取节点 ${nodeAddress} 的当前批处理大小: ${error instanceof Error ? error.message : String(error)}`);
      logger.warn('可能节点尚未完全升级或未正确初始化，跳过批处理大小设置');
      return false;
    }
    
    // 设置批处理大小
    logger.info(`正在设置节点 ${nodeAddress} 的批处理大小为 ${batchSize}...`);
    const tx = await syncEngine.setMaxBatchSize(batchSize);
    logger.info(`设置批处理大小交易已发送，哈希: ${tx.hash}`);
    await tx.wait();
    
    // 验证设置
    try {
      const newBatchSize = await syncEngine.maxBatchSize();
      logger.info(`节点 ${nodeAddress} 设置后的批处理大小: ${newBatchSize}`);
      const success = newBatchSize.toString() === batchSize.toString();
      if (success) {
        logger.success(`成功设置节点 ${nodeAddress} 的批处理大小为 ${batchSize}`);
      } else {
        logger.error(`验证失败: 节点 ${nodeAddress} 批处理大小设置不一致`);
      }
      return success;
    } catch (error) {
      logger.warn(`无法验证节点 ${nodeAddress} 的批处理大小设置: ${error instanceof Error ? error.message : String(error)}`);
      return true; // 假设设置成功
    }
  } catch (error) {
    logger.error(`设置节点 ${nodeAddress} 批处理大小失败: ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
}

// 检查节点是否需要升级
async function checkNodeUpgradeNeeded(
  nodeAddress: string,
  implementationAddress: string,
  signer: HardhatSigner
): Promise<boolean> {
  try {
    // 创建代理合约接口
    const proxyInterface = Interface.from([
      'function implementation() external view returns (address)'
    ]);

    // 创建代理合约实例
    const proxyContract = new ethers.Contract(
      nodeAddress,
      proxyInterface,
      signer
    );

    // 获取当前实现地址
    const currentImpl = await proxyContract.implementation();
    return currentImpl.toLowerCase() !== implementationAddress.toLowerCase();
  } catch (error) {
    if (error instanceof Error) {
      console.error(`检查升级状态失败: ${error.message}`);
    } else {
      console.error(`检查升级状态失败: ${String(error)}`);
    }
    return false;
  }
}

// 检查节点版本
async function checkNodeVersion(
  nodeAddress: string,
  signer: HardhatSigner
): Promise<string> {
  try {
    // 创建代理合约接口
    const proxyInterface = Interface.from([
      'function implementation() external view returns (address)'
    ]);

    // 创建代理合约实例
    const proxyContract = new ethers.Contract(
      nodeAddress,
      proxyInterface,
      signer
    );

    // 获取当前实现地址
    const currentImpl = await proxyContract.implementation();
    return currentImpl;
  } catch (error) {
    if (error instanceof Error) {
      console.error(`检查节点版本失败: ${error.message}`);
    } else {
      console.error(`检查节点版本失败: ${String(error)}`);
    }
    return '';
  }
}

async function main() {
  await assertLegacyExecutionAllowed('Legacy fleet upgrade');
  const deployment = await ensureLegacyHardhatDeployment({ ownerIndex: 1 });

  // 初始化日志记录器
  const logsDir = path.join(__dirname, '../../logs');
  const logPath = path.join(logsDir, 'upgrade-all-nodes.log');
  const logger = new FileLogger(logPath, network.name);

  try {
    // 获取批处理大小
    const batchSize = getBatchSize();
    logger.info(`使用批处理大小: ${batchSize}`);
    
    // 合约默认批处理大小
    const CONTRACT_DEFAULT_BATCH_SIZE = 50;
    
    // 获取当前网络和环境
    const currentEnv = getActiveEnvironment();
    logger.info(`当前环境: ${currentEnv}`);
    
    const deployData = deployment;
    
    // 获取工厂地址
    if (!deployData.spenderFactory) {
      logger.error('部署数据中未找到工厂地址');
      throw new Error('部署数据中未找到工厂地址');
    }
    
    const factoryAddress = deployData.spenderFactory;
    logger.info(`使用工厂地址: ${factoryAddress}`);
    
    // 检查是否有实现地址
    if (!deployData.implementation) {
      logger.error('部署数据中未找到实现地址，请先部署SyncEngineV2实现');
      throw new Error('部署数据中未找到实现地址');
    }
    
    const implementationAddress = deployData.implementation;
    logger.info(`使用实现地址: ${implementationAddress}`);
    
    // 获取需要升级的节点列表
    const spenders = deployData.spenders || [];
    if (spenders.length === 0) {
      logger.error('部署数据中未找到任何节点');
      throw new Error('部署数据中未找到任何节点');
    }
    
    logger.info(`找到 ${spenders.length} 个节点需要升级`);
    
    const signers = await ethers.getSigners();
    if (signers.length === 0) {
      throw new Error('Hardhat 网络未配置可用签名者');
    }
    
    logger.info(`已创建 ${signers.length} 个签名者`);
    
    // 打印每个签名者的地址
    for (let i = 0; i < signers.length; i++) {
      logger.info(`签名者 ${i+1}: ${signers[i].address}`);
    }
    
    // 检查所有节点的当前状态
    logger.info('\n----- 预检阶段: 检查节点状态 -----');
    const nodesToUpgrade: string[] = [];
    
    for (const nodeAddress of spenders) {
      let needsUpgrade = false;
      
      // 用任意一个签名者检查状态
      for (const signer of signers) {
        try {
          needsUpgrade = await checkNodeUpgradeNeeded(
            nodeAddress, 
            implementationAddress,
            signer
          );
          
          if (needsUpgrade) {
            nodesToUpgrade.push(nodeAddress);
          }
          
          await checkNodeVersion(nodeAddress, signer);
          break;
        } catch (error) {
          logger.warn(`检查节点 ${nodeAddress} 状态失败: ${error instanceof Error ? error.message : String(error)}`);
          // 如果当前签名者失败，尝试下一个
          continue;
        }
      }
    }
    
    if (nodesToUpgrade.length === 0) {
      logger.success('所有节点已经是最新版本，无需升级');
      
      // 仍然检查批处理大小
      logger.info('\n----- 跳过升级，只检查批处理大小 -----');
    } else {
      // 如果有节点需要升级，执行升级流程
      logger.info('\n----- 第一阶段: 尝试使用工厂合约批量升级 -----');
      logger.info(`有 ${nodesToUpgrade.length} 个节点需要升级`);
      
      let allUpgraded = false;
      
      // 尝试每个签名者进行批量升级
      for (const signer of signers) {
        logger.info(`尝试使用签名者 ${signer.address} 批量升级所有节点`);
        const success = await upgradeAllWithFactory(
          factoryAddress,
          implementationAddress,
          signer,
          logger
        );
        
        if (success) {
          allUpgraded = true;
          logger.success(`使用签名者 ${signer.address} 成功批量升级所有节点`);
          break;
        }
      }
      
      // 记录需要单独处理的节点
      let remainingSpenders = [...nodesToUpgrade];
      
      // 如果批量升级成功，则所有节点都已升级
      if (allUpgraded) {
        logger.success(`所有 ${nodesToUpgrade.length} 个节点已通过工厂合约批量升级`);
        remainingSpenders = [];
      } else {
        // 如果批量升级失败，尝试使用upgradeSpender方法逐个升级
        logger.info('\n----- 第二阶段: 尝试使用工厂合约逐个升级 -----');
        
        for (const signer of signers) {
          if (remainingSpenders.length === 0) break;
          
          logger.info(`尝试使用签名者 ${signer.address} 逐个升级节点`);
          const result = await upgradeNodesWithFactory(
            factoryAddress,
            remainingSpenders,
            implementationAddress,
            signer,
            logger
          );
          
          // 更新剩余需要处理的节点
          remainingSpenders = result.failed;
          logger.info(`使用签名者 ${signer.address} 成功升级了 ${result.success.length} 个节点，还剩 ${remainingSpenders.length} 个节点`);
          
          if (remainingSpenders.length === 0) {
            logger.success('所有节点已成功升级');
            break;
          }
        }
      }
      
      // 如果还有剩余节点，尝试直接与代理交互
      if (remainingSpenders.length > 0) {
        logger.info('\n----- 第三阶段: 尝试直接与代理合约交互升级 -----');
        logger.info(`还有 ${remainingSpenders.length} 个节点需要直接升级`);
        
        const directResults: {address: string, upgraded: boolean}[] = [];
        
        for (const nodeAddress of remainingSpenders) {
          let upgraded = false;
          
          for (const signer of signers) {
            logger.info(`尝试使用签名者 ${signer.address} 直接升级节点 ${nodeAddress}`);
            const success = await upgradeDirectly(
              nodeAddress,
              implementationAddress,
              signer
            );
            
            if (success) {
              upgraded = true;
              logger.success(`使用签名者 ${signer.address} 成功直接升级节点 ${nodeAddress}`);
              break;
            }
          }
          
          directResults.push({address: nodeAddress, upgraded});
          
          if (!upgraded) {
            logger.error(`节点 ${nodeAddress} 无法升级，所有签名者都失败`);
          }
        }
        
        // 统计直接升级结果
        const successDirect = directResults.filter(r => r.upgraded).length;
        const failedDirect = directResults.filter(r => !r.upgraded).length;
        
        logger.info(`直接升级结果 - 成功: ${successDirect}, 失败: ${failedDirect}`);
      }
    }
    
    // 升级后验证阶段 - 在任何升级操作后添加
    logger.info('\n----- 升级后验证阶段 -----');
    logger.info('检查所有节点的升级后状态');
    
    // 等待一小段时间，确保区块链状态已更新
    await new Promise(resolve => setTimeout(resolve, 2000));
    
    const nodeVersions: Array<{ address: string; version: string }> = [];
    let allNodesUpgraded = true;
    
    for (const nodeAddress of spenders) {
      let versionChecked = false;
      
      // 尝试使用所有签名者检查版本
      for (const signer of signers) {
        if (versionChecked) break;
        
        try {
          const version = await checkNodeVersion(nodeAddress, signer);
          nodeVersions.push({ address: nodeAddress, version });
          
          if (version !== 'SyncEngine v2.3 with Permit2' && version !== '未知版本') {
            logger.warn(`节点 ${nodeAddress} 可能未成功升级，当前版本: ${version}`);
            allNodesUpgraded = false;
          }
          
          versionChecked = true;
        } catch (error) {
          logger.warn(`检查节点 ${nodeAddress} 状态失败: ${error instanceof Error ? error.message : String(error)}`);
          // 如果当前签名者失败，尝试下一个
          continue;
        }
      }
      
      if (!versionChecked) {
        logger.error(`无法获取节点 ${nodeAddress} 的版本信息，所有签名者都失败`);
        nodeVersions.push({ address: nodeAddress, version: '无法获取' });
        allNodesUpgraded = false;
      }
    }
    
    // 输出所有节点的版本信息
    logger.info('\n所有节点的版本状态:');
    for (const node of nodeVersions) {
      logger.info(`${node.address}: ${node.version}`);
    }
    
    if (allNodesUpgraded) {
      logger.success('所有节点都已成功升级到 SyncEngine v2.3 with Permit2');
    } else {
      logger.warn('部分节点可能未成功升级，请检查上方的版本信息');
    }
    
    // 只在批处理大小与默认值不同时设置批处理大小
    if (batchSize !== CONTRACT_DEFAULT_BATCH_SIZE) {
      logger.info('\n----- 最终阶段: 设置批处理大小 -----');
      logger.info(`请求的批处理大小(${batchSize})与合约默认值(${CONTRACT_DEFAULT_BATCH_SIZE})不同，将进行设置`);
      
      const batchSizeResults: {address: string, success: boolean}[] = [];
      
      for (const nodeAddress of spenders) {
        let success = false;
        
        for (const signer of signers) {
          logger.info(`尝试使用签名者 ${signer.address} 设置节点 ${nodeAddress} 的批处理大小`);
          const result = await setBatchSize(
            nodeAddress,
            batchSize,
            CONTRACT_DEFAULT_BATCH_SIZE,
            signer,
            logger
          );
          
          if (result) {
            success = true;
            logger.success(`使用签名者 ${signer.address} 成功设置节点 ${nodeAddress} 的批处理大小为 ${batchSize}`);
            break;
          }
        }
        
        batchSizeResults.push({address: nodeAddress, success});
        
        if (!success) {
          logger.error(`节点 ${nodeAddress} 无法设置批处理大小，所有签名者都失败`);
        }
      }
      
      // 统计批处理大小设置结果
      const successBatch = batchSizeResults.filter(r => r.success).length;
      const failedBatch = batchSizeResults.filter(r => !r.success).length;
      
      logger.info(`批处理大小设置结果 - 成功: ${successBatch}, 失败: ${failedBatch}`);
    } else {
      logger.info('\n----- 跳过批处理大小设置 -----');
      logger.info(`请求的批处理大小(${batchSize})与合约默认值(${CONTRACT_DEFAULT_BATCH_SIZE})相同，无需设置`);
    }
    
    // 整体结果统计
    logger.info('\n==== 批量升级整体结果 ====');
    logger.info(`总节点数: ${spenders.length}`);
    if (nodesToUpgrade.length > 0) {
      logger.info(`需要升级的节点: ${nodesToUpgrade.length}/${spenders.length}`);
    } else {
      logger.info('所有节点均已是最新版本');
    }
    
    // 更新部署数据
    deployData.lastUpgradeTime = new Date().toISOString();
    deployData.batchSize = batchSize;
    
    writeLegacyDeploymentArtifacts(deployData);
    logger.success('部署信息已更新');
    
  } catch (error) {
    logger.error('批量升级过程中发生错误', error);
    process.exit(1);
  }
}

// 执行批量升级
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });