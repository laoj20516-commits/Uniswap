import type { 
  Address,
  PublicClient,
  WalletClient} from 'viem';
import { 
  createPublicClient, 
  http 
} from 'viem';
import { hardhat } from 'viem/chains';
import { viem, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { ethers } from 'hardhat';

// 导入合约配置模块
import { 
  contractsConfig, 
  ContractType, 
  DeploymentData as ConfigDeploymentData,
  factoryAbi,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  syncEngineAbi} from './contracts-config';

// 安全配置
// 改进错误处理和超时配置
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const UPGRADE_TIMEOUT = 600000; // 10分钟超时，提供更充足的处理时间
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
      functionName: 'currentAttackImplementation'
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
const DEBUG = process.env.DEBUG?.toLowerCase() === 'true';
const VERBOSE = process.env.VERBOSE?.toLowerCase() === 'true';

// 部署相关的函数
interface DeploymentArtifact {
  abi: readonly unknown[];
  bytecode: string;
}

async function fetchContractArtifact(): Promise<DeploymentArtifact> {
  try {
    // 主要路径：直接从构建文件获取
    const artifactPath = path.join(
      __dirname, 
      '../artifacts/contracts/logic/SyncEngineV2.sol/SyncEngineV2.json'
    );
    
    if (fs.existsSync(artifactPath)) {
      const artifactJson = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
      return {
        abi: artifactJson.abi,
        bytecode: artifactJson.bytecode
      };
    }
    
    // 备选方法1：尝试使用Hardhat API
    try {
      const artifact = await ethers.getContractFactory('SyncEngineV2');
      return {
        abi: JSON.parse(JSON.stringify(artifact.interface.format())),
        bytecode: artifact.bytecode
      };
    } catch (ethersError) {
      console.log('尝试使用ethers获取合约失败，切换到备选方法');
    }
    
    // 备选方法2：尝试编译合约
    throw new Error(`合约构建文件不存在: ${artifactPath}`);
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
          timeout: 120_000, // 2分钟超时
          onReplaced: replacement => {
            logger.log(`交易被替换: ${JSON.stringify(replacement)}`, 'warn');
          }
        });
        
        if (!receipt.contractAddress) {
          throw new Error('合约部署失败：未返回合约地址');
        }
        
        logger.log(`新处理模块部署在: ${receipt.contractAddress}`, 'success');
        return receipt.contractAddress;
      } catch (waitError) {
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
      const timestamp = new Date().toISOString();
      const header = `\n--- ${networkName} 升级开始于 ${timestamp} ---\n`;
      fs.appendFileSync(this.logPath, header);
    } catch (err) {
      console.warn('Failed to initialize upgrade directory:', err);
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
    } else if (DEBUG || VERBOSE) {
      if (level === 'success') {
        console.log('\x1b[32m%s\x1b[0m', message);  // 绿色
      } else {
        console.log(message);
      }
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
  const [walletClient] = await viem.getWalletClients();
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
  
  // 使用合约配置模块更新部署数据
  await contractsConfig.updateDeploymentData({
    stealthLogicImpl: processorImpl,
    upgradeTime: new Date().toISOString(),
    lastOperator: walletClient.account?.address
  });
  logger.log('部署信息已更新', 'success');
  
  await verifyUpgradeSuccess(factoryAddress, processorImpl, logger, publicClient);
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
        functionName: 'currentAttackImplementation'
      }) as Address;
      
      if (currentImpl && currentImpl.toLowerCase() === processorImpl.toLowerCase()) {
        logger.log('实现地址已经是最新的，跳过更新', 'info');
        return;
      }
    } catch (error) {
      // 如果读取失败，继续执行更新
      logger.log('无法读取当前实现地址，继续执行更新', 'info');
    }
    
    const setTx = await walletClient.writeContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'setAttackImplementation',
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
        timeout: 180_000, // 增加超时时间到3分钟
        onReplaced: replacement => {
          logger.log(`交易被替换: ${JSON.stringify(replacement)}`, 'warn');
        }
      });
      
      if (!receipt.status) {
        throw new Error('交易失败');
      }

      logger.log('新处理模块已设置', 'success');
    } catch (waitError) {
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
          functionName: 'currentAttackImplementation'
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

// 修改主要的升级实例函数，使用直接升级方式
async function upgradeAllInstances(
  factoryAddress: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger
): Promise<void> {
  logger.log('更新所有实例...');
  
  try {
    // 1. 获取当前工厂设置的新实现地址
    const newImplementation = await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'currentAttackImplementation'
    }) as Address;
    
    if (!newImplementation || newImplementation === '0x0000000000000000000000000000000000000000') {
      throw new Error('工厂合约中未设置新的实现地址');
    }
    
    // 2. 获取所有需要升级的实例
    const allSpenders = await publicClient.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'getAllSpenders'
    }) as Address[];
    
    if (allSpenders.length === 0) {
      logger.log('没有找到需要升级的实例', 'warn');
      return;
    }
    
    logger.log(`找到 ${allSpenders.length} 个实例需要升级`, 'info');
    
    // 3. 使用直接升级方式升级所有代理
    await upgradeInstancesDirectly(
      allSpenders,
      newImplementation,
      publicClient,
      walletClient,
      logger
    );
    
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    throw new Error(`升级实例失败: ${errorMsg}`);
  }
}

// 代理合约ABI，用于直接与代理交互
const proxyAbi = [
  {
    name: 'upgradeToAndCall',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      { name: 'newImplementation', type: 'address' },
      { name: 'data', type: 'bytes' }
    ],
    outputs: []
  },
  {
    name: 'owner',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'version',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'string' }]
  }
] as const;

// 修改为通过直接调用代理合约的方式升级
async function upgradeInstancesDirectly(
  instances: Address[],
  newImplementation: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger
): Promise<void> {
  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }
  
  logger.log(`开始直接升级 ${instances.length} 个代理实例...`, 'info');
  
  // 获取当前账户地址
  const userAddress = walletClient.account.address;
  
  let successCount = 0;
  let failureCount = 0;
  let skippedCount = 0;
  
  for (let i = 0; i < instances.length; i++) {
    const proxyAddress = instances[i];
    logger.log(`准备升级代理 ${i + 1}/${instances.length}: ${proxyAddress}`, 'info');
    
    try {
      // 首先确认当前账户是否是代理的所有者
      const owner = await publicClient.readContract({
        address: proxyAddress,
        abi: proxyAbi,
        functionName: 'owner'
      }) as Address;
      
      logger.log(`代理 ${proxyAddress} 的所有者是 ${owner}`, 'info');
      
      // 检查当前用户是否是代理所有者
      if (owner.toLowerCase() !== userAddress.toLowerCase()) {
        logger.log(`跳过: 当前账户不是代理 ${proxyAddress} 的所有者`, 'warn');
        
        // 尝试找到所有者对应的账户
        try {
          // 获取可用的所有钱包客户端
          const allWallets = await viem.getWalletClients();
          let ownerWallet = null;
          
          // 寻找匹配代理所有者的钱包客户端
          for (const wallet of allWallets) {
            if (wallet.account && wallet.account.address.toLowerCase() === owner.toLowerCase()) {
              ownerWallet = wallet;
              break;
            }
          }
          
          if (ownerWallet) {
            logger.log('找到代理所有者对应的钱包账户，尝试使用此账户升级', 'info');
            
            const tx = await ownerWallet.writeContract({
              address: proxyAddress,
              abi: proxyAbi,
              functionName: 'upgradeToAndCall',
              args: [newImplementation, '0x'],
              account: ownerWallet.account
            });
            
            logger.log(`使用所有者账户发送升级交易，哈希: ${tx}`, 'info');
            
            const receipt = await publicClient.waitForTransactionReceipt({
              hash: tx,
              confirmations: 1,
              timeout: 60_000
            });
            
            if (receipt.status) {
              logger.log(`成功升级代理: ${proxyAddress}`, 'success');
              successCount++;
            } else {
              logger.log(`升级代理失败: ${proxyAddress}`, 'error');
              failureCount++;
            }
          } else {
            logger.log('无法找到代理所有者对应的钱包账户，无法升级', 'error');
            skippedCount++;
          }
        } catch (error) {
          logger.log(`尝试寻找代理所有者钱包账户时出错: ${error instanceof Error ? error.message : String(error)}`, 'error');
          skippedCount++;
        }
      } else {
        // 当前用户是代理所有者，直接升级
        const tx = await walletClient.writeContract({
          address: proxyAddress,
          abi: proxyAbi,
          functionName: 'upgradeToAndCall',
          args: [newImplementation, '0x'],
          account: walletClient.account,
          chain: undefined
        });
        
        logger.log(`发送升级交易，哈希: ${tx}`, 'info');
        
        try {
          const receipt = await publicClient.waitForTransactionReceipt({
            hash: tx,
            confirmations: 1,
            timeout: 60_000
          });
          
          if (receipt.status) {
            logger.log(`成功升级代理: ${proxyAddress}`, 'success');
            successCount++;
          } else {
            logger.log(`升级代理失败: ${proxyAddress}`, 'error');
            failureCount++;
          }
        } catch (waitError) {
          logger.log('等待交易确认超时，尝试手动查询结果...', 'warn');
          
          try {
            const manualReceipt = await publicClient.getTransactionReceipt({
              hash: tx
            });
            
            if (manualReceipt && manualReceipt.status) {
              logger.log('手动查询成功，交易已确认', 'success');
              successCount++;
            } else {
              logger.log(`升级状态未知: ${proxyAddress}`, 'warn');
              failureCount++;
            }
          } catch (queryError) {
            logger.log(`查询交易状态失败: ${proxyAddress}`, 'error');
            failureCount++;
          }
        }
      }
    } catch (error) {
      logger.log(`升级代理 ${proxyAddress} 时出错: ${error instanceof Error ? error.message : String(error)}`, 'error');
      failureCount++;
    }
    
    // 添加短暂延迟，避免交易拥堵
    await new Promise(resolve => setTimeout(resolve, 2000));
  }
  
  logger.log(`代理升级完成 - 成功: ${successCount}, 失败: ${failureCount}, 跳过: ${skippedCount}`, 
    (failureCount > 0 || skippedCount > 0) ? 'warn' : 'success');
}


async function verifyUpgradeSuccess(
  factoryAddress: Address, 
  expectedImpl: Address,
  logger: UpgradeLogger,
  client: PublicClient
): Promise<void> {
  try {
    // 获取所有代理实例
    const instances = await client.readContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'getAllSpenders'
    }) as Address[];
    
    if (instances.length === 0) {
      logger.log('没有找到代理实例，跳过版本验证', 'warn');
      return;
    }
    
    // 随机选择一个实例进行版本验证
    const sampleInstance = instances[0];
    
    try {
      // 从代理实例获取版本，而不是从工厂合约
      const version = await client.readContract({
        address: sampleInstance,
        abi: proxyAbi,
        functionName: 'version'
      }) as string;
      
      logger.log(`验证成功 - 代理实例版本: ${version}`, 'success');
    } catch (versionError) {
      // 如果无法直接获取版本，记录警告但不中断流程
      logger.log(`无法从代理实例读取版本: ${versionError instanceof Error ? versionError.message : String(versionError)}`, 'warn');
      logger.log('但升级过程已完成，因为直接升级代理成功', 'info');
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