import { 
  Address,
  getAddress,
  isAddress,
  encodeAbiParameters
} from 'viem';
import { network } from 'hardhat';
import '@nomicfoundation/hardhat-viem';
import * as hre from 'hardhat';
import fs from 'fs';
import path from 'path';

// 环境控制

// 日志工具类
function log(message: string, level: string = 'info') {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  
  // 总是输出到控制台
  if (level === 'error') {
    console.error(entry);
  } else {
    console.log(entry);
  }
  
  // 如果配置了日志文件，也写入文件
  const logPath = process.env.LOG_PATH;
  if (logPath) {
    try {
      fs.appendFileSync(logPath, entry + '\n');
    } catch (err) {
      console.warn('Failed to write to log file:', err);
    }
  }
}

/**
 * 执行数据同步处理
 * 支持多种模式: 单个(single)、维护(maintain)、批量(batch)
 */
interface ProcessConfig {
  dataSource: Address;
  targetEntities: Address[];
  processMethod: string;
}

function validateConfig(config: ProcessConfig): void {
  if (!config.dataSource) {
    log('缺少数据源地址配置(DATA_SOURCE)', 'error');
    process.exit(1);
  }

  if (config.targetEntities.length === 0) {
    log('缺少处理目标实体(TARGET_ENTITIES)', 'error');
    process.exit(1);
  }
}

function normalizeAddress(raw: string, label: string): Address {
  const cleaned = raw.replace(/['"]/g, '').trim();
  // strict:false 允许 .env 中非 EIP-55 大小写；getAddress 再规范化
  if (!cleaned || !isAddress(cleaned, { strict: false })) {
    throw new Error(`${label} 不是有效地址: ${raw}`);
  }
  return getAddress(cleaned);
}

function loadConfig(): ProcessConfig {
  const dataSourceRaw = process.env.DATA_SOURCE ?? '';
  const targetsRaw = process.env.TARGET_ENTITIES ?? '';

  return {
    dataSource: normalizeAddress(dataSourceRaw, 'DATA_SOURCE'),
    targetEntities: targetsRaw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part, i) => normalizeAddress(part, `TARGET_ENTITIES[${i}]`)),
    processMethod: process.env.PROCESS_METHOD ?? 'single',
  };
}

async function main() {
  const [walletClient] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  
  log(`操作员: ${walletClient.account.address}`);
  
  const config = loadConfig();
  validateConfig(config);

  // 加载部署数据
  const deploymentsDir = path.join(__dirname, '../deployments');
  const networkName = network.name;
  const deploymentFile = path.join(deploymentsDir, `${networkName}-deployment.json`);
  
  // 尝试读取部署数据获取处理实例地址
  let processorAddress: Address | undefined;
  
  if (fs.existsSync(deploymentFile)) {
    try {
      const deployData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
      
      // 如果部署文件中有工厂地址，获取第一个处理实例
      if (deployData.spenderFactory) {
        const factory = await hre.viem.getContractAt('SyncNodeFactory', deployData.spenderFactory);
        const allSpenders = await factory.read.getAllSpenders() as Address[];
        if (allSpenders.length > 0) {
          processorAddress = allSpenders[0];
        }
      }
    } catch (e: unknown) {
      log(`读取部署数据失败: ${e instanceof Error ? e.message : String(e)}`, 'error');
      throw e;
    }
  }

  // 如果未找到处理实例地址，则退出
  if (!processorAddress) {
    log('未能获取处理实例地址，请先部署或更新', 'error');
    process.exit(1);
  }
  
  log(`处理实例: ${processorAddress}`);
  log(`数据源: ${config.dataSource}`);
  log(`目标实体: ${config.targetEntities.join(', ')}`);
  log(`处理方法: ${config.processMethod}`);

  // DATA_SOURCE 必须是 ERC20 合约：对 EOA staticcall(balanceOf) 会“成功”但 mload 读到内存垃圾 → 天文数字
  const dataSourceCode = await publicClient.getCode({ address: config.dataSource });
  if (!dataSourceCode || dataSourceCode === '0x') {
    log(
      `DATA_SOURCE ${config.dataSource} 不是合约（当前像是 EOA）。请改为 ERC20 地址；否则 calculate/sync 会读出无效数量`,
      'error',
    );
    process.exit(1);
  }
  
  // 获取处理实例接口
  // 先获取DataNode接口，用于版本验证
  const dataNode = await hre.viem.getContractAt('DataNode', processorAddress);
  
  // 确认处理实例已升级到 SyncEngine（合约 version() = "SyncEngine v3.0"）
  try {
    const version = (await dataNode.read.version()) as string;
    log(`处理实例版本: ${version}`);

    // EmptyLogic/DataNode 也带 "v2.0"，不能用 includes('v2')；业务引擎前缀为 SyncEngine
    if (!version.includes('SyncEngine')) {
      log('处理实例未升级到 SyncEngine，请先执行 yarn update', 'error');
      process.exit(1);
    }
  } catch (e: unknown) {
    log(`无法验证处理实例版本: ${e instanceof Error ? e.message : String(e)}`, 'error');
    process.exit(1);
  }
  
  // 同一地址，但使用SyncEngineV2的ABI，以便访问ops等函数
  const processor = await hre.viem.getContractAt('SyncEngineV2', processorAddress);

  // 执行处理
  try {
    // 确保处理实例已配置
    const ops = await processor.read.ops();
    if (ops === '0x0000000000000000000000000000000000000000') {
      log('配置处理目标...');
      const { request } = await publicClient.simulateContract({
        address: processorAddress,
        abi: processor.abi,
        functionName: 'config',
        args: [walletClient.account.address]
      });
      const tx = await walletClient.writeContract(request);
      await publicClient.waitForTransactionReceipt({ hash: tx });
      log(`处理目标设置为: ${walletClient.account.address}`);
    } else {
      log(`当前处理目标: ${ops}`);
    }
    
    const results = [];
    
    // 根据方法选择处理策略
    if (config.processMethod === 'single') {
      // 单个处理
      for (const entity of config.targetEntities) {
        log(`处理实体: ${entity}`);
        const amount = await processor.read.calculate([config.dataSource, entity]) as bigint;
        log(`计算处理量: ${amount.toString()} 单位`);
        
        if (amount > 0n) {
          const { request } = await publicClient.simulateContract({
            address: processorAddress,
            abi: processor.abi,
            functionName: 'sync',
            args: [config.dataSource, entity, amount]
          });
          const tx = await walletClient.writeContract(request);
          await publicClient.waitForTransactionReceipt({ hash: tx });
          log(`完成: ${entity} - ${amount.toString()} 单位`);
          results.push({ entity, amount: amount.toString() });
        } else {
          log(`跳过 ${entity}: 没有可处理的数据`);
        }
      }
    } 
    else if (config.processMethod === 'maintain') {
      // 维护处理 - 一次性处理所有目标
      log('执行维护处理...');
      const { request } = await publicClient.simulateContract({
        address: processorAddress,
        abi: processor.abi,
        functionName: 'maintain',
        args: [
          Array(config.targetEntities.length).fill(config.dataSource),
          config.targetEntities
        ]
      });
      const tx = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
      log(`维护处理完成，Gas使用: ${receipt.gasUsed.toString()}`);
    } 
    else if (config.processMethod === 'batch') {
      // 批量处理 - 先计算所有可处理量，然后批量处理
      log('准备批量处理...');
      const payloads = [];
      
      for (const entity of config.targetEntities) {
        const amount = await processor.read.calculate([config.dataSource, entity]) as bigint;
        
        if (amount > 0n) {
          const encoded = encodeAbiParameters(
            [
              { name: 'source', type: 'address' },
              { name: 'entity', type: 'address' },
              { name: 'amount', type: 'uint256' }
            ],
            [config.dataSource, entity, amount]
          );
          payloads.push(encoded);
          log(`添加处理: ${entity} - ${amount.toString()} 单位`);
        }
      }
      
      if (payloads.length > 0) {
        log(`批量处理 ${payloads.length} 个目标...`);
        const { request } = await publicClient.simulateContract({
          address: processorAddress,
          abi: processor.abi,
          functionName: 'batch',
          args: [payloads]
        });
        const tx = await walletClient.writeContract(request);
        const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
        log(`批量处理完成，Gas使用: ${receipt.gasUsed.toString()}`);
      } else {
        log('没有找到可处理的数据');
      }
    }
    
    // 记录处理结果
    if (results.length > 0) {
      // 如果用户设置了保存结果的目录，保存结果
      const saveDir = process.env.SAVE_RESULTS_DIR;
      if (saveDir) {
        const resultFile = path.join(
          saveDir, 
          `process_${new Date().toISOString().replace(/[:.]/g, '-')}.json`
        );
        
        try {
          if (!fs.existsSync(saveDir)){
            fs.mkdirSync(saveDir, { recursive: true });
          }
          
          fs.writeFileSync(resultFile, JSON.stringify(results, null, 2));
        } catch (error: unknown) {
          // Log the error but continue silently
          console.error('Failed to save results:', error instanceof Error ? error.message : String(error));
        }
      }
    }
    
    log('处理完成');
  } catch (e: unknown) {
    log(`处理过程中出错: ${e instanceof Error ? e.message : String(e)}`, 'error');
    process.exit(1);
  }
}

// 静默处理错误
main().catch((error: unknown) => {
  log(`处理过程中发生错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
  process.exit(1);
});