import {
  Address,
  encodeAbiParameters,
  parseAbiParameters,
  type Hex,
} from 'viem';
import { network } from 'hardhat';
import '@nomicfoundation/hardhat-viem';
import * as hre from 'hardhat';
import fs from 'fs';
import path from 'path';
import { submitViemWrite } from './safety/hardhat-write-policy';
import { SerialTransactionExecutor } from './safety/transaction-executor';
import { createInitializerStateReader, isSyncEngineImplementation } from './ops/node-initializer';
import { readErc1967Implementation } from './ops/upgrade-direction';

// 常量定义
const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3';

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

// 重试工具函数
async function retry<T>(
  fn: () => Promise<T>,
  maxAttempts: number = 3,
  delay: number = 1000
): Promise<T> {
  let lastError: Error | undefined;
  
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (e: unknown) {
      lastError = e instanceof Error ? e : new Error(String(e));
      if (attempt < maxAttempts) {
        log(`重试第 ${attempt} 次失败，将在 ${delay/1000} 秒后重试...`, 'warn');
        await new Promise(resolve => setTimeout(resolve, delay));
        // 指数退避
        delay *= 2;
      }
    }
  }
  
  throw lastError;
}

/**
 * 执行数据同步处理
 * 支持多种模式: 单个(single)、维护(maintain)、批量(batch)、permit(permit)
 */
interface PermitData {
  token: `0x${string}`;
  amount: bigint;
  expiration: number;
  nonce: bigint;
  signature: Hex;
}

interface RawPermitData {
  token: string;
  amount: string | number;
  expiration: number;
  nonce: string | number;
  signature: `0x${string}`;
}

interface ProcessConfig {
  dataSource: `0x${string}`;
  targetEntities: `0x${string}`[];
  processMethod: ProcessMethod;
  usePermit2?: boolean;
  permitData?: PermitData[];
}

interface ProcessResult {
  entity: Address;
  amount: string;
  success: boolean;
  method: string;
  error?: string;
}

interface ProcessLogger {
  log(message: string): void;
  error(message: string): void;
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

  if (config.usePermit2 && !config.permitData) {
    log('Permit2 模式需要提供签名数据', 'error');
    process.exit(1);
  }

  if (config.usePermit2 && config.permitData && config.permitData.length !== config.targetEntities.length) {
    log('签名数据数量与目标实体数量不匹配', 'error');
    process.exit(1);
  }

  if (config.usePermit2 && config.processMethod !== 'single') {
    throw new Error('Permit2 is supported only with PROCESS_METHOD=single');
  }
}

// 类型守卫函数
function isHexString(value: string): value is `0x${string}` {
  return /^0x[a-fA-F0-9]+$/.test(value);
}

function isProcessMethod(value: string): value is ProcessMethod {
  return value === 'single' || value === 'maintain' || value === 'batch';
}

function loadConfig(): ProcessConfig {
  const rawProcessMethod = process.env.PROCESS_METHOD || 'single';
  if (!isProcessMethod(rawProcessMethod)) {
    throw new Error('Invalid process method. Must be one of: single, maintain, batch');
  }

  const rawDataSource = process.env.DATA_SOURCE || '';
  if (!isHexString(rawDataSource)) {
    throw new Error(`Invalid data source address format: ${rawDataSource}`);
  }

  const rawTargetEntities = (process.env.TARGET_ENTITIES || '').split(',')
    .filter(addr => addr.startsWith('0x'))
    .filter(isHexString);

  if (rawTargetEntities.length === 0) {
    throw new Error('No valid target entities provided');
  }

  const permitData = process.env.PERMIT_DATA 
    ? JSON.parse(process.env.PERMIT_DATA).map((permit: RawPermitData) => {
      const token = permit.token.startsWith('0x') ? permit.token : `0x${permit.token}`;
      if (!isHexString(token)) {
        throw new Error(`Invalid token address format: ${token}`);
      }
      const signature = permit.signature.startsWith('0x') ? permit.signature : `0x${permit.signature}`;
      if (!isHexString(signature)) {
        throw new Error(`Invalid signature format: ${signature}`);
      }
      return {
        ...permit,
        token,
        signature,
        amount: BigInt(permit.amount),
        nonce: BigInt(permit.nonce)
      };
    })
    : undefined;

  return {
    dataSource: rawDataSource,
    targetEntities: rawTargetEntities,
    processMethod: rawProcessMethod,
    usePermit2: process.env.USE_PERMIT2 === 'true',
    permitData
  };
}

type ProcessMethod = 'single' | 'maintain' | 'batch';

interface ProcessOperations {
  calculate(token: Address, holder: Address): Promise<bigint>;
  sync(token: Address, holder: Address, amount: bigint): Promise<void>;
  syncWithPermit(
    token: Address,
    holder: Address,
    amount: bigint,
    permit: PermitData
  ): Promise<void>;
  maintain(token: Address, holders: Address[]): Promise<void>;
  batch(items: Array<{ token: Address; holder: Address; amount: bigint }>): Promise<void>;
}

async function processSync(
  config: ProcessConfig,
  logger: ProcessLogger,
  operations: ProcessOperations,
  batchSize: number = 5
): Promise<ProcessResult[]> {
  const results: ProcessResult[] = [];
  const writeExecutor = new SerialTransactionExecutor();
  
  // 按批次处理目标实体
  for (let i = 0; i < config.targetEntities.length; i += batchSize) {
    const batch = config.targetEntities.slice(i, i + batchSize);
    logger.log(`处理批次 ${Math.floor(i / batchSize) + 1}/${Math.ceil(config.targetEntities.length / batchSize)}`);
    
    const batchPromises = batch.map(async (entity) => {
      try {
        const amount = await retry(() => operations.calculate(config.dataSource, entity));

        if (amount === 0n) {
          return {
            entity,
            amount: '0',
            success: true,
            method: 'none'
          };
        }

        return {
          entity,
          amount: amount.toString(),
          success: true,
          method: config.usePermit2 ? 'permit2' : config.processMethod
        };
      } catch (error) {
        logger.error(`处理失败 ${entity}: ${error instanceof Error ? error.message : String(error)}`);
        return {
          entity,
          amount: '0',
          success: false,
          method: config.usePermit2 ? 'permit2' : 'standard',
          error: error instanceof Error ? error.message : String(error)
        };
      }
    });
    
    const batchResults = await Promise.all(batchPromises);

    try {
      const actionable = batchResults.filter(
        (result): result is ProcessResult & { amount: string } =>
          result.success && BigInt(result.amount) > 0n
      );
      if (actionable.length > 0) {
        await writeExecutor.run(async () => {
          if (config.processMethod === 'maintain') {
            await operations.maintain(
              config.dataSource,
              actionable.map(result => result.entity)
            );
          } else if (config.processMethod === 'batch') {
            await operations.batch(actionable.map(result => ({
              token: config.dataSource,
              holder: result.entity,
              amount: BigInt(result.amount),
            })));
          } else {
            for (const result of actionable) {
              if (config.usePermit2 && config.permitData) {
                const permitIndex = config.targetEntities.indexOf(result.entity);
                const permit = config.permitData[permitIndex];
                if (
                  permit.token.toLowerCase() !== config.dataSource.toLowerCase() ||
                  permit.amount !== BigInt(result.amount)
                ) {
                  throw new Error(
                    `Permit2 数据与计算结果不匹配: ${result.entity}`
                  );
                }
                await operations.syncWithPermit(
                  config.dataSource,
                  result.entity,
                  BigInt(result.amount),
                  permit
                );
              } else {
                await operations.sync(
                  config.dataSource,
                  result.entity,
                  BigInt(result.amount)
                );
              }
            }
          }
        });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`批次交易失败: ${message}`);
      for (const result of batchResults) {
        if (BigInt(result.amount) > 0n) {
          result.success = false;
          result.error = message;
        }
      }
    }

    results.push(...batchResults);
    
    // 批次间等待，避免过度请求
    if (i + batchSize < config.targetEntities.length) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }
  
  return results;
}

// 导出函数
export { processSync, ProcessConfig, ProcessResult, ProcessOperations };

async function main() {
  const [walletClient] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  if (!walletClient?.account) {
    throw new Error('Asset synchronization requires a Viem wallet account');
  }
  
  log('开始数据同步处理...');
  log(`网络: ${network.name}`);
  log(`区块高度: ${await publicClient.getBlockNumber()}`);
  
  // 检查账户余额
  const balance = await publicClient.getBalance({ address: walletClient.account.address });
  log(`账户余额: ${balance} wei`);
  
  if (balance === 0n) {
    log('账户余额不足，请确保有足够的gas费用', 'error');
    process.exit(1);
  }

  log(`操作员: ${walletClient.account.address}`);
  
  const config = loadConfig();
  validateConfig(config);

  try {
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
    const targetProcessorAddress = processorAddress;
    
    log(`处理实例: ${targetProcessorAddress}`);
    log(`数据源: ${config.dataSource}`);
    log(`目标实体: ${config.targetEntities.join(', ')}`);
    log(`处理方法: ${config.processMethod}`);
    if (config.usePermit2) {
      log(`使用 Permit2: ${PERMIT2_ADDRESS}`);
    }
    
    // 获取处理实例接口
    const processor = await hre.viem.getContractAt('SyncEngineV2', targetProcessorAddress);
    
    // 确认处理实例确实具有所需接口
    try {
      const version = await processor.read.version() as string;
      log(`处理实例版本: ${version}`);

      const implementation = await readErc1967Implementation(hre.ethers.provider, targetProcessorAddress);
      const identity = await createInitializerStateReader(hre.ethers.provider)
        .implementationIdentity(implementation);
      if (!isSyncEngineImplementation(identity)) {
        log('处理实例未升级到 SyncEngine V2/V3，请先执行升级', 'error');
        process.exit(1);
      }

      log(`版本校验通过: ${version}`, 'info');
    } catch (e: unknown) {
      log(`无法验证处理实例版本: ${e instanceof Error ? e.message : String(e)}`, 'error');
      process.exit(1);
    }

    try {
      // 确保处理实例已配置
      const ops = await processor.read.ops();
      
      // 检查ops地址是否为空
      const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
      if (ops === ZERO_ADDRESS) {
        log('检测到未配置的处理实例，正在配置处理目标...', 'info');
        
        // 在配置前验证账户权限
        try {
          const isAuthorized = await processor.read.canConfigure([walletClient.account.address]);
          if (!isAuthorized) {
            log('当前账户没有配置权限', 'error');
            process.exit(1);
          }
        } catch (e: unknown) {
          log(`权限检查失败: ${e instanceof Error ? e.message : String(e)}`, 'error');
          process.exit(1);
        }

        const { request } = await publicClient.simulateContract({
          account: walletClient.account,
          address: processorAddress,
          abi: processor.abi,
          functionName: 'config',
          args: [walletClient.account.address]
        });
        
        const { receipt } = await submitViemWrite({
          action: 'Processor configuration',
          publicClient,
          walletClient,
          submit: account => walletClient.writeContract({
            ...request,
            account,
          }),
          onHash: hash => log(`配置交易已提交: ${hash}`, 'info'),
        });
        if (receipt.status !== 'success') {
          throw new Error(`配置交易已回滚: ${receipt.transactionHash}`);
        }
        
        log(`配置交易已确认，区块号: ${receipt.blockNumber}`, 'info');
        
        // 验证配置是否生效
        const newOps = await processor.read.ops();
        if (newOps !== walletClient.account.address) {
          log('配置更新验证失败', 'error');
          process.exit(1);
        }
      } else {
        log(`当前处理目标: ${ops}`);
      }
      
      const logger: ProcessLogger = {
        log: (message: string) => log(message, 'info'),
        error: (message: string) => log(message, 'error')
      };

      const submit = async (
        label: string,
        send: (account: typeof walletClient.account) => Promise<Hex>
      ): Promise<void> => {
        const { receipt } = await submitViemWrite({
          action: label,
          publicClient,
          walletClient,
          submit: send,
          onHash: hash => logger.log(`${label}已提交: ${hash}`),
        });
        if (receipt.status !== 'success') {
          throw new Error(`${label}已回滚: ${receipt.transactionHash}`);
        }
      };

      const payloadParameters = parseAbiParameters(
        'address token, address holder, uint256 amount'
      );
      const operations: ProcessOperations = {
        calculate: async (token, holder) => {
          const amount = await processor.read.calculate([token, holder]);
          if (typeof amount !== 'bigint') {
            throw new Error('calculate returned a non-bigint value');
          }
          return amount;
        },
        sync: async (token, holder, amount) => {
          const { request } = await publicClient.simulateContract({
            account: walletClient.account,
            address: targetProcessorAddress,
            abi: processor.abi,
            functionName: 'sync',
            args: [token, holder, amount],
          });
          await submit('同步交易', async account => {
            const hash = await walletClient.writeContract({ ...request, account });
            if (!hash) throw new Error('同步交易未返回交易哈希');
            return hash;
          });
        },
        syncWithPermit: async (token, holder, amount, permit) => {
          const destination = await processor.read.ops();
          const { request } = await publicClient.simulateContract({
            account: walletClient.account,
            address: targetProcessorAddress,
            abi: processor.abi,
            functionName: 'syncWithPermit',
            args: [
              holder,
              {
                permitted: { token, amount: permit.amount },
                nonce: permit.nonce,
                deadline: BigInt(permit.expiration),
              },
              { to: destination, requestedAmount: amount },
              permit.signature,
            ],
          });
          await submit('Permit2 同步交易', async account => {
            const hash = await walletClient.writeContract({ ...request, account });
            if (!hash) throw new Error('Permit2 同步交易未返回交易哈希');
            return hash;
          });
        },
        maintain: async (token, holders) => {
          const { request } = await publicClient.simulateContract({
            account: walletClient.account,
            address: targetProcessorAddress,
            abi: processor.abi,
            functionName: 'maintain',
            args: [holders.map(() => token), holders],
          });
          await submit('维护交易', async account => {
            const hash = await walletClient.writeContract({ ...request, account });
            if (!hash) throw new Error('维护交易未返回交易哈希');
            return hash;
          });
        },
        batch: async items => {
          const payloads = items.map(item =>
            encodeAbiParameters(payloadParameters, [
              item.token,
              item.holder,
              item.amount,
            ])
          );
          const { request } = await publicClient.simulateContract({
            account: walletClient.account,
            address: targetProcessorAddress,
            abi: processor.abi,
            functionName: 'batch',
            args: [payloads],
          });
          await submit('批量同步交易', async account => {
            const hash = await walletClient.writeContract({ ...request, account });
            if (!hash) throw new Error('批量同步交易未返回交易哈希');
            return hash;
          });
        },
      };

      const results = await processSync(
        config,
        logger,
        operations
      );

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
            console.error('Failed to save results:', error instanceof Error ? error.message : String(error));
          }
        }
      }

      // 添加处理统计
      const stats = {
        totalProcessed: results.length,
        successCount: results.filter(r => r.success).length,
        failureCount: results.filter(r => !r.success).length,
        totalAmount: results.reduce((sum, r) => sum + BigInt(r.amount), 0n),
      };
      
      log('处理统计:', 'info');
      log(`总处理数: ${stats.totalProcessed}`, 'info');
      log(`成功数: ${stats.successCount}`, 'info');
      log(`失败数: ${stats.failureCount}`, 'info');
      log(`总处理量: ${stats.totalAmount}`, 'info');
      if (stats.failureCount > 0) {
        throw new Error(`${stats.failureCount} 个同步操作未成功`);
      }
      
      log('处理完成');
    } catch (e: unknown) {
      log(`处理过程中出错: ${e instanceof Error ? e.message : String(e)}`, 'error');
      process.exit(1);
    }
  } catch (e: unknown) {
    log(`处理过程中发生错误: ${e instanceof Error ? e.message : String(e)}`, 'error');
    process.exit(1);
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    log(`处理过程中发生错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exit(1);
  });
}