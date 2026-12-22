// set-batch-size.ts - 设置所有节点的批处理大小为默认值
import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { assertHardhatLocalWriteOnly } from './safety/hardhat-write-policy';

// 日志工具
class Logger {
  static info(message: string): void {
    console.log(`[INFO] ${message}`);
  }

  static success(message: string): void {
    console.log(`✅ ${message}`);
  }

  static error(message: string): void {
    console.error(`❌ ${message}`);
  }

  static warn(message: string): void {
    console.warn(`⚠️ ${message}`);
  }
}

// 默认的批处理大小
const DEFAULT_BATCH_SIZE = 50;

interface BatchSizeResult {
  address: string;
  success: boolean;
  error?: string;
  previousBatchSize?: string;
  newBatchSize?: string;
  alreadySet?: boolean;
  txHash?: string;
}

async function main() {
  await assertHardhatLocalWriteOnly('Legacy batch-size configuration');
  // 加载部署数据
  const deploymentsDir = path.join(__dirname, '../deployments');
  const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
  
  if (!fs.existsSync(deploymentFile)) {
    Logger.error(`未找到网络 ${network.name} 的部署文件`);
    process.exit(1);
  }
  
  const deployData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
  
  // 获取需要设置批处理大小的节点列表
  const spenders = deployData.spenders ?? [];
  if (spenders.length === 0) {
    Logger.error('部署数据中未找到任何节点');
    process.exit(1);
  }
  
  Logger.info(`找到 ${spenders.length} 个节点需要设置批处理大小`);
  const signers = await ethers.getSigners();
  const signersByAddress = new Map(
    await Promise.all(signers.map(async signer => [
      (await signer.getAddress()).toLowerCase(),
      signer,
    ] as const))
  );
  
  // 创建一个结果记录
  const results: BatchSizeResult[] = [];
  
  // 设置每个节点的批处理大小
  for (const nodeAddress of spenders) {
    Logger.info(`\n处理节点: ${nodeAddress}`);
    
    try {
      const syncEngineInterface = new ethers.Interface([
        'function owner() view returns (address)',
        'function maxBatchSize() view returns (uint256)',
        'function setMaxBatchSize(uint256) returns ()'
      ]);
      const readOnlyNode = new ethers.Contract(
        nodeAddress,
        syncEngineInterface,
        ethers.provider
      );
      const owner = await readOnlyNode.owner() as string;
      const ownerSigner = signersByAddress.get(owner.toLowerCase());

      if (!ownerSigner) {
        Logger.error(`Hardhat 签名者中不存在节点所有者 ${owner}`);
        results.push({
          address: nodeAddress,
          success: false,
          error: `缺少所有者签名者: ${owner}`
        });
        continue;
      }
      
      Logger.info(`找到节点所有者: ${owner}`);
      const nodeContract = new ethers.Contract(
        nodeAddress,
        syncEngineInterface,
        ownerSigner
      );
      
      // 检查当前批处理大小
      try {
        const currentBatchSize = await nodeContract.maxBatchSize();
        Logger.info(`当前批处理大小: ${currentBatchSize.toString()}`);
        
        // 如果批处理大小已经是默认值，则跳过
        if (currentBatchSize.toString() === DEFAULT_BATCH_SIZE.toString()) {
          Logger.info(`节点 ${nodeAddress} 的批处理大小已经是默认值 ${DEFAULT_BATCH_SIZE}`);
          results.push({
            address: nodeAddress,
            success: true,
            previousBatchSize: currentBatchSize.toString(),
            newBatchSize: currentBatchSize.toString(),
            alreadySet: true
          });
          continue;
        }
      } catch (error) {
        Logger.warn(`无法获取当前批处理大小: ${error instanceof Error ? error.message : String(error)}`);
        // 继续尝试设置
      }
      
      // 设置批处理大小
      try {
        const tx = await nodeContract.setMaxBatchSize(DEFAULT_BATCH_SIZE);
        Logger.info(`已发送交易设置批处理大小: ${tx.hash}`);
        
        // 等待交易确认
        const receipt = await tx.wait();
        
        if (receipt!.status === 1) {
          Logger.success(`成功设置节点 ${nodeAddress} 的批处理大小为 ${DEFAULT_BATCH_SIZE}`);
          results.push({
            address: nodeAddress,
            success: true,
            txHash: tx.hash,
            newBatchSize: DEFAULT_BATCH_SIZE.toString()
          });
        } else {
          Logger.error(`设置批处理大小的交易失败: ${tx.hash}`);
          results.push({
            address: nodeAddress,
            success: false,
            txHash: tx.hash,
            error: '交易失败'
          });
        }
      } catch (error) {
        Logger.error(`设置批处理大小时出错: ${error instanceof Error ? error.message : String(error)}`);
        results.push({
          address: nodeAddress,
          success: false,
          error: error instanceof Error ? error.message : String(error)
        });
      }
    } catch (error) {
      Logger.error(`处理节点 ${nodeAddress} 时出错: ${error instanceof Error ? error.message : String(error)}`);
      results.push({
        address: nodeAddress,
        success: false,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }
  
  // 保存结果
  const timestamp = new Date().toISOString().replace(/:/g, '-');
  const resultsDir = path.join(__dirname, '../results');
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  
  const resultsFile = path.join(resultsDir, `batch-size-${timestamp}.json`);
  fs.writeFileSync(resultsFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    network: network.name,
    defaultBatchSize: DEFAULT_BATCH_SIZE,
    results: results
  }, null, 2));
  
  Logger.success(`批处理大小设置结果已保存到: ${resultsFile}`);
  
  // 总结
  const successCount = results.filter(r => r.success).length;
  Logger.info('\n总结:');
  Logger.info(`总节点数: ${results.length}`);
  Logger.info(`成功设置: ${successCount}`);
  Logger.info(`设置失败: ${results.length - successCount}`);
  
  if (successCount === results.length) {
    Logger.success('所有节点批处理大小设置成功');
  } else {
    Logger.warn(`有 ${results.length - successCount} 个节点设置失败`);
  }
}

// 运行脚本
main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });