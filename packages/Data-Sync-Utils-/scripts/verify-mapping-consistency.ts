import { ethers, network } from 'hardhat';
import { logger } from './logger';
import fs from 'fs';
import path from 'path';

interface OnchainProxyMapping {
  proxy: string;
  owner: string;
  ops: string;
  ownerMapping: string;
  opsMapping: string;
  ownerConsistent: boolean;
  opsConsistent: boolean;
}

interface InvalidMapping {
  type: 'owner' | 'ops';
  address: string;
  expected: string;
  actual: string;
}

interface OffchainMismatch {
  type: 'missing_onchain' | 'mismatch' | 'missing_offchain';
  userAddress: string;
  offchainProxy: string | null;
  onchainProxy: string;
}

/**
 * 一致性检查脚本
 * 对比链上的owner→spender映射与链下数据库记录
 * 用于确保两者保持同步，并在发现不一致时发出警报
 */
async function main(): Promise<void> {
  try {
    logger.info('===== 映射一致性检查 =====');
    
    // 获取部署配置
    logger.info('读取部署配置...');
    const deployments = require('../deployments/localhost-deployment.json');
    
    if (!deployments || !deployments.spenderFactory) {
      logger.error('未找到有效的部署配置，请先运行部署脚本');
      process.exit(1);
    }
    
    const factoryAddress = deployments.spenderFactory;
    logger.info(`工厂地址: ${factoryAddress}`);
    if ((await ethers.provider.getCode(factoryAddress)) === '0x') {
      throw new Error(`工厂 ${factoryAddress} 在 ${network.name} 上没有合约代码（链是否已重启？请重新部署）`);
    }
    
    const factory = await ethers.getContractAt(
      'SyncNodeFactory',
      factoryAddress
    );
    logger.info('工厂合约已连接');
    
    // 1. 从链上获取所有代理节点
    logger.info('\n=== 获取链上数据 ===');
    
    const spenderCount = await factory.getSpenderCount();
    logger.info(`链上节点总数: ${spenderCount.toString()}`);
    
    if (Number(spenderCount) === 0) {
      logger.info('未找到已注册的代理节点，请先创建节点');
      return;
    }
    
    const allSpenders = await factory.getAllSpenders();
    logger.info(`获取到 ${allSpenders.length} 个代理节点`);
    
    // 2. 构建链上映射数据
    const onchainMappings: Record<string, OnchainProxyMapping> = {};
    const ownersToSpenders: Record<string, string> = {};
    const invalidMappings: InvalidMapping[] = [];
    
    for (let i = 0; i < allSpenders.length; i++) {
      const proxy = allSpenders[i];
      
      // 获取代理的所有者信息
      try {
        const proxyContract = await ethers.getContractAt('EmptyLogic', proxy);
        
        const owner = await proxyContract.owner();
        const ops = await proxyContract.ops();
        
        logger.info(`代理 ${i+1}/${allSpenders.length}: ${proxy}`);
        logger.info(`- Owner: ${owner}`);
        logger.info(`- Ops: ${ops}`);
        
        // 检查工厂中的映射
        const mappedProxy = await factory.userToSpender(owner);
        const mappedOpsProxy = await factory.userToSpender(ops);
        
        // 记录映射关系
        ownersToSpenders[owner] = proxy;
        if (owner !== ops) {
          ownersToSpenders[ops] = proxy;
        }
        
        // 检查映射一致性
        if (mappedProxy !== proxy) {
          logger.warn(`⚠️ 不一致: owner(${owner}) 映射应为 ${proxy}, 但实际为 ${mappedProxy}`);
          invalidMappings.push({
            type: 'owner',
            address: owner,
            expected: proxy,
            actual: mappedProxy
          });
        }
        
        if (owner !== ops && mappedOpsProxy !== proxy) {
          logger.warn(`⚠️ 不一致: ops(${ops}) 映射应为 ${proxy}, 但实际为 ${mappedOpsProxy}`);
          invalidMappings.push({
            type: 'ops',
            address: ops,
            expected: proxy,
            actual: mappedOpsProxy
          });
        }
        
        // 记录对象
        onchainMappings[proxy] = {
          proxy,
          owner,
          ops,
          ownerMapping: mappedProxy,
          opsMapping: mappedOpsProxy,
          ownerConsistent: mappedProxy === proxy,
          opsConsistent: owner === ops || mappedOpsProxy === proxy
        };
        
      } catch (e) {
        logger.error(`检查代理 ${proxy} 时出错: ${e instanceof Error ? e.message : String(e)}`);
      }
      
      // 每10个节点输出一次进度
      if ((i + 1) % 10 === 0 || i + 1 === allSpenders.length) {
        logger.info(`进度: ${i+1}/${allSpenders.length} (${Math.floor((i+1)/allSpenders.length*100)}%)`);
      }
    }
    
    // 3. 读取链下数据库记录（如有）
    logger.info('\n=== 检查链下数据 ===');
    
    let offchainData: Record<string, string> | null = null;
    const offchainDataPath = path.join(__dirname, '../data/offchain-mappings.json');
    
    if (fs.existsSync(offchainDataPath)) {
      try {
        offchainData = JSON.parse(fs.readFileSync(offchainDataPath, 'utf8')) as Record<string, string>;
        logger.info(`成功读取链下数据: ${Object.keys(offchainData!).length} 条记录`);
      } catch (e) {
        logger.error(`读取链下数据失败: ${e instanceof Error ? e.message : String(e)}`);
      }
    } else {
      logger.info('未找到链下数据文件，将只验证链上数据一致性');
    }
    
    // 4. 对比链上与链下数据（如有链下数据）
    if (offchainData) {
      logger.info('\n=== 链上链下数据对比 ===');
      
      const mismatches: OffchainMismatch[] = [];
      let matched = 0;
      let missing = 0;
      
      // 检查链下数据在链上是否存在且一致
      for (const [userAddress, expectedProxy] of Object.entries(offchainData)) {
        const onchainProxy = await factory.userToSpender(userAddress);
        
        if (onchainProxy === ethers.ZeroAddress) {
          logger.warn(`⚠️ 链下数据中的用户 ${userAddress} 在链上没有映射`);
          missing++;
          mismatches.push({
            type: 'missing_onchain',
            userAddress,
            offchainProxy: expectedProxy,
            onchainProxy: ethers.ZeroAddress
          });
        } else if (onchainProxy.toLowerCase() !== expectedProxy.toLowerCase()) {
          logger.warn(`⚠️ 不一致: 用户 ${userAddress} - 链下为 ${expectedProxy}, 链上为 ${onchainProxy}`);
          mismatches.push({
            type: 'mismatch',
            userAddress,
            offchainProxy: expectedProxy,
            onchainProxy
          });
        } else {
          matched++;
        }
      }
      
      // 检查链上是否有链下没记录的映射
      const onchainUsers = Object.keys(ownersToSpenders);
      const offchainUsers = Object.keys(offchainData);
      const missingOffchain = onchainUsers.filter(user => !offchainUsers.includes(user));
      
      for (const user of missingOffchain) {
        logger.warn(`⚠️ 链上用户 ${user} 在链下数据中没有记录`);
        mismatches.push({
          type: 'missing_offchain',
          userAddress: user,
          onchainProxy: ownersToSpenders[user],
          offchainProxy: null
        });
      }
      
      // 输出对比结果
      logger.info('\n对比结果:');
      logger.info(`- 一致映射数: ${matched}`);
      logger.info(`- 链上缺失数: ${missing}`);
      logger.info(`- 链下缺失数: ${missingOffchain.length}`);
      logger.info(`- 不一致映射: ${mismatches.length - missing - missingOffchain.length}`);
      logger.info(`- 总问题数: ${mismatches.length}`);
      
      // 保存不一致数据
      if (mismatches.length > 0) {
        const mismatchFilePath = path.join(__dirname, '../results', `mapping-mismatches-${Date.now()}.json`);
        fs.writeFileSync(mismatchFilePath, JSON.stringify({
          timestamp: new Date().toISOString(),
          mismatches
        }, null, 2));
        logger.info(`不一致数据已保存到: ${mismatchFilePath}`);
      }
    }
    
    // 5. 检查链上映射一致性结果
    logger.info('\n=== 链上映射一致性结果 ===');
    
    const totalProxies = allSpenders.length;
    const consistentOwners = Object.values(onchainMappings).filter(m => m.ownerConsistent).length;
    const consistentOps = Object.values(onchainMappings).filter(m => m.opsConsistent).length;
    
    logger.info(`Owner映射一致性: ${consistentOwners}/${totalProxies} (${Math.floor(consistentOwners/totalProxies*100)}%)`);
    logger.info(`Ops映射一致性: ${consistentOps}/${totalProxies} (${Math.floor(consistentOps/totalProxies*100)}%)`);
    
    if (invalidMappings.length > 0) {
      logger.warn(`\n⚠️ 发现 ${invalidMappings.length} 个不一致的映射:`);
      
      // 保存链上不一致数据
      const onchainMismatchPath = path.join(__dirname, '../results', `onchain-mismatches-${Date.now()}.json`);
      fs.writeFileSync(onchainMismatchPath, JSON.stringify({
        timestamp: new Date().toISOString(),
        inconsistencies: invalidMappings
      }, null, 2));
      logger.info(`链上不一致数据已保存到: ${onchainMismatchPath}`);
      
      // 提供修复建议
      logger.info('\n=== 修复建议 ===');
      logger.info('1. 对于每个不一致的映射，可使用代理合约的transferOps函数刷新映射:');
      logger.info('   - 先调用 proxy.transferOps(tempAddress)');
      logger.info('   - 再调用 proxy.transferOps(originalAddress)');
      logger.info('2. 或者直接在工厂合约中调用syncOps函数:');
      logger.info('   - factory.syncOps(oldOwner, newOwner) // 由代理合约调用');
    } else {
      logger.info('✅ 所有链上映射一致');
    }
    
    // 6. 保存完整报告
    const reportData = {
      timestamp: new Date().toISOString(),
      factoryAddress,
      spenderCount: spenderCount.toString(),
      proxyMappings: onchainMappings,
      invalidMappings,
      consistencyStats: {
        totalProxies,
        consistentOwners,
        consistentOps,
        ownerConsistencyPercentage: Math.floor(consistentOwners/totalProxies*100),
        opsConsistencyPercentage: Math.floor(consistentOps/totalProxies*100),
        totalInconsistencies: invalidMappings.length
      }
    };
    
    const reportPath = path.join(__dirname, '../results', `mapping-report-${Date.now()}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(reportData, null, 2));
    logger.info(`\n完整报告已保存到: ${reportPath}`);
    
  } catch (error) {
    logger.error(`一致性检查失败: ${error instanceof Error ? error.message : String(error)}`);
    console.error(error);
    process.exitCode = 1;
  }
}

// 执行检查
if (require.main === module) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

export default main;
