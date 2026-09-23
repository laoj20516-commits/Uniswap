import type { 
  Address,
  Hash,
  PublicClient,
  WalletClient} from 'viem';
import { 
  createPublicClient, 
  getAddress,
  http,
  isAddress,
  zeroAddress,
} from 'viem';
import { hardhat } from 'viem/chains';
import hre, { network } from 'hardhat';
import fs from 'fs';
import path from 'path';

// 导入合约配置模块
import { 
  contractsConfig, 
  ContractType, 
  DeploymentData as ConfigDeploymentData,
  factoryAbi,
  loadContractArtifact,
} from './contracts-config';

// 安全配置
// 改进错误处理和超时配置
const UPGRADE_TIMEOUT = 600_000; // waitForTransactionReceipt 上限（10 分钟）
const MAX_RETRY_ATTEMPTS = 3; // 最大重试次数
const LOG_PATH = path.join(process.cwd(), 'logs/upgrade.log'); // 添加LOG_PATH定义

// Logger 接口定义
interface UpgradeLogger {
  log(message: string, level?: string): void;
}

// 使用配置模块中的DeploymentData类型
type DeployData = ConfigDeploymentData;

// 修复captureFactoryState函数未定义问题
async function captureFactoryState(
  factoryAddress: Address, 
  publicClient: PublicClient,
  logger: UpgradeLogger
) {
  try {
    const currentImplementation = await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'currentUpgradeImplementation'
    });

    const spendersCount = await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'getSpenderCount'
    });
    
    logger.log(`捕获回滚点: ${currentImplementation}`, 'info');
    logger.log(`当前实例数量: ${spendersCount}`, 'info');
    
    return {
      currentImplementation,
      spendersCount: Number(spendersCount)
    };
  } catch (error: unknown) {
    logger.log(`捕获状态失败: ${error instanceof Error ? error.message : String(error)}`, 'error');
    return null;
  }
}

// 环境配置

// 部署相关的函数
interface DeploymentArtifact {
  abi: readonly unknown[];
  bytecode: string;
}

async function fetchContractArtifact(): Promise<DeploymentArtifact> {
  try {
    const artifact = loadContractArtifact('SyncEngineV2');
    if (!artifact.bytecode) {
      throw new Error('SyncEngineV2 artifact 缺少 bytecode');
    }
    return { abi: artifact.abi, bytecode: artifact.bytecode };
  } catch (error) {
    throw new Error(`无法获取合约构建信息: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function deployProcessor(
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger
): Promise<Address> {
  logger.log('部署高效处理组件...');
  
  let attempts = 0;
  while (attempts < MAX_RETRY_ATTEMPTS) {
    try {
      const artifact = await fetchContractArtifact();
      
      if (!walletClient.account) {
        throw new Error('钱包账户未初始化');
      }
      
      // 修改部署配置，添加较小的确认数和较长的超时时间
      const deployHash = await walletClient.deployContract({
        abi: artifact.abi,
        bytecode: artifact.bytecode as `0x${string}`,
        account: walletClient.account,
        chain: undefined
      });
      
      logger.log(`合约部署交易已发送，哈希: ${deployHash}`);
      
      try {
        // 提高等待交易的超时时间，避免超时错误
        const receipt = await publicClient.waitForTransactionReceipt({
          hash: deployHash,
          confirmations: 1, // 仅等待1个确认即可，避免在测试网上等待过长时间
          timeout: UPGRADE_TIMEOUT,
          onReplaced: replacement => {
            logger.log(`交易被替换: ${JSON.stringify(replacement)}`, 'warn');
          }
        });
        
        if (!receipt.contractAddress) {
          throw new Error('合约部署失败：未返回合约地址');
        }
        
        logger.log(`新处理模块部署在: ${receipt.contractAddress}`, 'success');
        return receipt.contractAddress;
      } catch {
        // 如果等待交易超时，尝试手动查询交易
        logger.log('等待交易确认超时，尝试手动查询交易...', 'warn');
        
        // 等待几秒钟后重试
        await new Promise(resolve => setTimeout(resolve, 5000));
        
        try {
          const manualReceipt = await publicClient.getTransactionReceipt({
            hash: deployHash
          });
          
          if (manualReceipt && manualReceipt.contractAddress) {
            logger.log(`手动查询成功，找到合约地址: ${manualReceipt.contractAddress}`, 'success');
            return manualReceipt.contractAddress;
          } else {
            throw new Error('手动查询未返回合约地址');
          }
        } catch (manualError) {
          throw new Error(`尝试手动查询交易失败: ${manualError instanceof Error ? manualError.message : String(manualError)}`);
        }
      }
    } catch (error) {
      attempts++;
      const wrappedError = error instanceof Error ? error : new Error(String(error));
      logger.log(`部署尝试 ${attempts}/${MAX_RETRY_ATTEMPTS} 失败: ${wrappedError.message}`, 'error');
      
      if (attempts >= MAX_RETRY_ATTEMPTS) {
        throw new Error(`多次尝试后部署失败: ${wrappedError.message}`);
      }
      
      // 等待后重试
      logger.log('等待10秒后重试部署...', 'info');
      await new Promise(resolve => setTimeout(resolve, 10000)); // 等待10秒
      logger.log('正在重试部署...', 'info');
    }
  }
  
  throw new Error('无法部署处理组件');
}

class FileLogger implements UpgradeLogger {
  private readonly logPath: string;

  constructor(networkName: string, customPath?: string) {
    this.logPath = customPath ?? LOG_PATH;
    this.initializeLog(networkName);
  }

  private initializeLog(networkName: string): void {
    try {
      const dir = path.dirname(this.logPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      // 每次升级覆盖写本轮日志，避免与历史失败（如旧 Attack/UUPS ABI）混在同一文件里
      const timestamp = new Date().toISOString();
      const header = `--- ${networkName} 升级开始于 ${timestamp} ---\n`;
      fs.writeFileSync(this.logPath, header);
    } catch (err) {
      console.warn('Failed to initialize upgrade log:', err);
    }
  }

  log(message: string, level: string = 'info'): void {
    this.writeToFile(message, level);
    this.writeToConsole(message, level);
  }

  private writeToFile(message: string, level: string): void {
    try {
      const entry = `${new Date().toISOString()}|${level}|${message}\n`;
      fs.appendFileSync(this.logPath, entry);
    } catch (err) {
      console.warn('Failed to write to log file:', err);
    }
  }

  private writeToConsole(message: string, level: string): void {
    if (level === 'error') {
      console.error(message);
    } else if (level === 'success') {
      console.log('\x1b[32m%s\x1b[0m', message);
    } else {
      console.log(message);
    }
  }
}

// 助手函数

async function main() {
  // 初始化合约配置模块
  await contractsConfig.initialize();
  
  const logger = new FileLogger(network.name);
  
  try {
    await performUpgrade(logger);
  } catch (error) {
    logger.log(`更新过程中发生错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exitCode = 1;
  }
}

async function initializeUpgrade(logger: UpgradeLogger): Promise<{
  walletClient: WalletClient;
  publicClient: PublicClient;
  deployData?: DeployData;
  factoryAddress: Address;
}> {
  const [walletClient] = await hre.viem.getWalletClients();
  logger.log(`操作员: ${walletClient.account?.address}`, 'info');
  
  // 使用合约配置模块获取工厂地址
  const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
  logger.log(`使用工厂合约地址: ${factoryAddress}`, 'info');
  
  // 获取部署数据
  const deployData = await contractsConfig.getDeploymentData() as DeployData | undefined;
  
  // 验证操作权限
  if (walletClient.account && deployData) {
    const hasPermission = await contractsConfig.hasUpgradePermission(walletClient.account.address);
    if (hasPermission) {
      logger.log('操作员权限验证通过', 'success');
    } else {
      logger.log('操作员权限验证失败，但继续执行', 'warn');
    }
  }
  
  const publicClient = createPublicClient({
    chain: hardhat,
    transport: http()
  });
  
  // 这里调用captureFactoryState，但是传入的是公共客户端而非直接调用
  await captureFactoryState(factoryAddress, publicClient, logger);

  return { walletClient, publicClient, deployData, factoryAddress };
}

// 添加更全面的工厂合约ABI定义，包括所有权相关函数

// 检查升级权限并授权，增加所有权检查和转移功能

async function verifyContractCompatibility(
  processorImpl: Address,
  publicClient: PublicClient,
  logger: UpgradeLogger
): Promise<boolean> {
  try {
    logger.log('验证合约兼容性...');
    
    // 检查新实现合约是否包含所需的接口
    
    // 读取实现合约的版本，确保它能够正确响应
    const version = await publicClient.readContract({
      address: processorImpl,
      abi: [{
        name: 'version',
        type: 'function',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'string' }]
      }] as const,
      functionName: 'version'
    });
    
    logger.log(`合约版本: ${version}`, 'success');
    
    return true;
  } catch (error) {
    logger.log(`合约兼容性检查失败: ${error instanceof Error ? error.message : String(error)}`, 'error');
    return false;
  }
}

async function performUpgrade(logger: UpgradeLogger): Promise<void> {
  const { 
    walletClient, 
    publicClient, 
    factoryAddress 
  } = await initializeUpgrade(logger);

  const processorImpl = await deployProcessor(publicClient, walletClient, logger);
  
  // 添加合约兼容性验证
  const isCompatible = await verifyContractCompatibility(processorImpl, publicClient, logger);
  if (!isCompatible) {
    const message = '新实现合约与现有系统不兼容，升级中止';
    logger.log(message, 'error');
    throw new Error(message);
  }
  
  await updateFactoryImplementation(
    factoryAddress, 
    processorImpl, 
    publicClient, 
    walletClient, 
    logger
  );
  
  await upgradeAllInstances(
    factoryAddress, 
    publicClient, 
    walletClient, 
    logger
  );

  // SyncEngine：从 EmptyLogic/DataNode 升级后必须 reinitializer(2) 初始化 Reentrancy/Pausable/ops
  await initializeNodesV2(factoryAddress, publicClient, walletClient, logger);
  
  // 使用合约配置模块更新部署数据
  await contractsConfig.updateDeploymentData({
    stealthLogicImpl: processorImpl,
    upgradeTime: new Date().toISOString(),
    lastOperator: walletClient.account?.address
  });
  logger.log('部署信息已更新', 'success');
  
  await verifyUpgradeSuccess(factoryAddress, logger);
  logger.log('升级完成', 'success');
}

async function updateFactoryImplementation(
  factoryAddress: Address,
  processorImpl: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger
): Promise<void> {
  logger.log('更新处理模块配置...');

  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }

  try {
    // 检查当前实现地址，避免不必要的交易
    try {
      const currentImpl = await publicClient.readContract({
        address: factoryAddress,
        abi: factoryAbi,
        functionName: 'currentUpgradeImplementation'
      }) as Address;
      
      if (currentImpl && currentImpl.toLowerCase() === processorImpl.toLowerCase()) {
        logger.log('实现地址已经是最新的，跳过更新', 'info');
        return;
      }
    } catch {
      // 如果读取失败，继续执行更新
      logger.log('无法读取当前实现地址，继续执行更新', 'info');
    }
    
    const setTx = await walletClient.writeContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'setUpgradeImplementation',
      args: [processorImpl],
      account: walletClient.account,
      chain: hardhat
    });

    logger.log(`更新实现交易已发送，哈希: ${setTx}`, 'info');
    
    try {
      // 降低确认数和增加超时时间
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: setTx,
        confirmations: 1, // 降低确认数
        timeout: UPGRADE_TIMEOUT,
        onReplaced: replacement => {
          logger.log(`交易被替换: ${JSON.stringify(replacement)}`, 'warn');
        }
      });
      
      if (!receipt.status) {
        throw new Error('交易失败');
      }

      logger.log('新处理模块已设置', 'success');
    } catch {
      // 如果等待超时，尝试手动查询交易
      logger.log('等待交易确认超时，尝试手动查询交易...', 'warn');
      
      // 等待几秒钟后重试
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      try {
        const manualReceipt = await publicClient.getTransactionReceipt({
          hash: setTx
        });
        
        if (manualReceipt && manualReceipt.status) {
          logger.log('手动查询成功，交易已确认', 'success');
        } else {
          logger.log('交易执行失败，状态为失败', 'error');
        }
      } catch (manualError) {
        logger.log(`手动查询交易失败: ${manualError instanceof Error ? manualError.message : String(manualError)}`, 'warn');
      }
    }
    
    // 无论交易确认如何，都尝试验证设置是否成功
    // 增加重试机制
    let retries = 0;
    const maxRetries = 3;
    let updatedImpl: Address | undefined;
    
    while (retries < maxRetries) {
      try {
        await new Promise(resolve => setTimeout(resolve, 5000)); // 等待5秒再检查
        
        updatedImpl = await publicClient.readContract({
          address: factoryAddress,
          abi: factoryAbi,
          functionName: 'currentUpgradeImplementation'
        }) as Address;
        
        if (updatedImpl.toLowerCase() === processorImpl.toLowerCase()) {
          logger.log(`实现地址验证成功: ${updatedImpl}`, 'success');
          break;
        } else {
          logger.log(`实现地址不匹配: 预期 ${processorImpl}，实际 ${updatedImpl}。重试 ${retries + 1}/${maxRetries}`, 'warn');
          retries++;
        }
      } catch (error) {
        // eslint-disable-next-line max-len
        logger.log(`验证实现地址失败: ${error instanceof Error ? error.message : String(error)}。重试 ${retries + 1}/${maxRetries}`, 'warn');
        retries++;
        
        if (retries >= maxRetries) {
          logger.log('多次尝试后无法验证实现地址，但将继续执行', 'warn');
        }
      }
    }
  } catch (error) {
    const wrappedError = error instanceof Error ? error : new Error(String(error));
    logger.log(wrappedError.message, 'error');
    throw wrappedError;
  }
}

// Transparent path: factory.upgradeAllSpenders -> ProxyAdmin.upgrade
async function upgradeAllInstances(
  factoryAddress: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger
): Promise<void> {
  logger.log('更新所有实例...');

  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }

  try {
    const newImplementation = (await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'currentUpgradeImplementation',
    })) as Address;

    if (!newImplementation || newImplementation === '0x0000000000000000000000000000000000000000') {
      throw new Error('工厂合约中未设置新的实现地址');
    }

    const allSpenders = (await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'getAllSpenders',
    })) as Address[];

    if (allSpenders.length === 0) {
      logger.log('没有找到需要升级的实例', 'warn');
      return;
    }

    logger.log(`找到 ${allSpenders.length} 个实例，通过工厂 ProxyAdmin 批量升级…`, 'info');

    const PAGE = 100n;
    if (BigInt(allSpenders.length) <= PAGE) {
      const tx = await walletClient.writeContract({
        address: factoryAddress,
        abi: factoryAbi,
        functionName: 'upgradeAllSpenders',
        args: [],
        account: walletClient.account,
        chain: undefined,
      });
      await publicClient.waitForTransactionReceipt({ hash: tx });
    } else {
      for (let offset = 0n; offset < BigInt(allSpenders.length); offset += PAGE) {
        const tx = await walletClient.writeContract({
          address: factoryAddress,
          abi: factoryAbi,
          functionName: 'upgradeSpendersRange',
          args: [offset, PAGE],
          account: walletClient.account,
          chain: undefined,
        });
        await publicClient.waitForTransactionReceipt({ hash: tx });
        logger.log(`已升级 offset=${offset} limit=${PAGE}`, 'info');
      }
    }

    logger.log(`工厂批量升级成功（${allSpenders.length} 个节点）`, 'success');
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`升级实例失败: ${errorMsg}`);
  }
}

/**
 * 合约语义：createSpender 仅跑 EmptyLogic/DataNode.initialize（Ownable）。
 * 升级到 SyncEngineV2 后，节点 Ownable owner 必须调用 initializeV2(ops)
 *（reinitializer(2)），否则 nonReentrant / whenNotPaused / ops 未正确初始化。
 *
 * 通过 hre.viem.getContractAt('SyncEngineV2', proxy) 使用实现 ABI 编解码。
 * 注意：Hardhat node 仍可能把 To 打成 TransparentUpgradeableProxy#<unrecognized-selector>
 *（地址绑定的是 proxy 字节码，不是实现）；可读名称以本脚本日志为准。
 * 已初始化的节点用 ops!=0 跳过，避免 estimateGas 在 node 控制台刷 Initializable revert。
 *
 * ops 默认取当前操作员；可用环境变量 OPS_ADDRESS 覆盖。
 * 仅当 wallet 是该节点 owner 时才能调用；否则记录警告，由对应 owner 自行调用。
 */
async function initializeNodesV2(
  factoryAddress: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger,
): Promise<void> {
  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }

  const operator = walletClient.account.address;
  const opsEnv = process.env.OPS_ADDRESS?.replace(/['"]/g, '').trim();
  let ops: Address = operator;
  if (opsEnv) {
    if (!isAddress(opsEnv, { strict: false })) {
      throw new Error(`OPS_ADDRESS 不是有效地址: ${opsEnv}`);
    }
    ops = getAddress(opsEnv);
  }

  const factory = await hre.viem.getContractAt('SyncNodeFactory', factoryAddress);
  const allSpenders = (await factory.read.getAllSpenders()) as Address[];

  if (allSpenders.length === 0) {
    logger.log('无节点，跳过 initializeV2', 'warn');
    return;
  }

  logger.log(
    `对 ${allSpenders.length} 个节点执行 SyncEngineV2.initializeV2(ops=${ops})…`,
    'info',
  );

  let initialized = 0;
  let alreadyDone = 0;
  let notOwner = 0;
  let failed = 0;

  for (const proxy of allSpenders) {
    try {
      // 实现 ABI：编解码与 artifact 对齐（node 控制台标签仍可能是 proxy 名，见函数注释）
      const engine = await hre.viem.getContractAt('SyncEngineV2', proxy);

      const owner = (await engine.read.owner()) as Address;
      if (owner.toLowerCase() !== operator.toLowerCase()) {
        logger.log(
          `跳过 ${proxy}: 节点 owner=${owner}，操作员不是 owner，需由 owner 调用 initializeV2`,
          'warn',
        );
        notOwner += 1;
        continue;
      }

      // initializeV2 成功后 ops 必为非零；用此跳过，避免重复调用触发 node 上的 Initializable revert 日志
      const currentOps = (await engine.read.ops()) as Address;
      if (currentOps && currentOps.toLowerCase() !== zeroAddress) {
        logger.log(
          `SyncEngineV2#initializeV2 已完成（ops=${currentOps}），跳过: ${proxy}`,
          'info',
        );
        alreadyDone += 1;
        continue;
      }

      logger.log(`SyncEngineV2#initializeV2(${ops}) → ${proxy}`, 'info');
      const tx = (await engine.write.initializeV2([ops])) as Hash;
      await publicClient.waitForTransactionReceipt({ hash: tx });
      logger.log(`SyncEngineV2#initializeV2 成功: ${proxy}`, 'success');
      initialized += 1;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (/InvalidInitialization|already|reinitializer|Initializable/i.test(msg)) {
        logger.log(`SyncEngineV2#initializeV2 已完成，跳过: ${proxy}`, 'info');
        alreadyDone += 1;
      } else {
        logger.log(`SyncEngineV2#initializeV2 失败 ${proxy}: ${msg}`, 'error');
        failed += 1;
      }
    }
  }

  logger.log(
    `initializeV2 汇总: 新初始化=${initialized}, 已完成=${alreadyDone}, 非owner跳过=${notOwner}, 失败=${failed}`,
    failed > 0 ? 'warn' : 'success',
  );

  if (failed > 0 && initialized === 0 && alreadyDone === 0) {
    throw new Error('所有可由本操作员初始化的节点 initializeV2 均失败');
  }
}

async function verifyUpgradeSuccess(
  factoryAddress: Address,
  logger: UpgradeLogger,
): Promise<void> {
  try {
    const factory = await hre.viem.getContractAt('SyncNodeFactory', factoryAddress);
    const instances = (await factory.read.getAllSpenders()) as Address[];
    
    if (instances.length === 0) {
      logger.log('没有找到代理实例，跳过版本验证', 'warn');
      return;
    }
    
    const sampleInstance = instances[0];
    
    try {
      // 用实现 ABI 读 proxy（与 processSync 一致）
      const engine = await hre.viem.getContractAt('SyncEngineV2', sampleInstance);
      const version = (await engine.read.version()) as string;
      
      logger.log(`验证成功 - SyncEngineV2#version @ ${sampleInstance}: ${version}`, 'success');
    } catch (versionError) {
      logger.log(`无法从代理实例读取版本: ${versionError instanceof Error ? versionError.message : String(versionError)}`, 'warn');
      logger.log('但升级过程已完成，请手动确认代理 version', 'info');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.log(`验证过程中发生非致命错误: ${message}`, 'warn');
    logger.log('但升级过程可能已成功完成，请手动验证', 'info');
  }
}


if (require.main === module) {
  main().catch((error: unknown) => {
    console.error('升级失败:', error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}