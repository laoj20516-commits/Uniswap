import { ethers, network } from 'hardhat';
import { logger } from './logger';

/**
 * 全面检查系统权限配置
 * 1. 检查工厂合约中的角色分配是否符合预期
 * 2. 检查权限是否正确限制了敏感操作
 * 3. 检查proxy权限是否正确设置
 */
async function main(): Promise<void> {
  try {
    logger.info('===== 系统权限检查 =====');
    
    // 获取部署配置
    logger.info('读取部署配置...');
    const deployments = require('../deployments/localhost-deployment.json');
    
    // 如果没有找到部署配置，提示用户先运行部署脚本
    if (!deployments || !deployments.spenderFactory) {
      logger.error('未找到有效的部署配置，请先运行部署脚本');
      process.exit(1);
    }
    
    const factoryAddress = deployments.spenderFactory;
    logger.info(`工厂地址: ${factoryAddress}`);
    if ((await ethers.provider.getCode(factoryAddress)) === '0x') {
      throw new Error(`工厂 ${factoryAddress} 在 ${network.name} 上没有合约代码（链是否已重启？请重新部署）`);
    }
    
    const [deployer] = await ethers.getSigners();
    logger.info(`检查账户: ${deployer.address}`);
    
    const factory = await ethers.getContractAt(
      'SyncNodeFactory',
      factoryAddress
    );
    logger.info('工厂合约已连接');
    
    // 检查角色配置
    const DEFAULT_ADMIN_ROLE = ethers.ZeroHash;
    const ADMIN_ROLE = await factory.ADMIN_ROLE();
    const UPGRADER_ROLE = await factory.UPGRADER_ROLE();
    
    logger.info('\n=== 角色定义 ===');
    logger.info(`DEFAULT_ADMIN_ROLE: ${DEFAULT_ADMIN_ROLE}`);
    logger.info(`ADMIN_ROLE: ${ADMIN_ROLE}`);
    logger.info(`UPGRADER_ROLE: ${UPGRADER_ROLE}`);
    
    // 获取所有账户持有的角色
    logger.info('\n=== 角色分配检查 ===');
    
    // 检查部署者的角色
    const hasDefaultAdmin = await factory.hasRole(DEFAULT_ADMIN_ROLE, deployer.address);
    const hasAdmin = await factory.hasRole(ADMIN_ROLE, deployer.address);
    const hasUpgrader = await factory.hasRole(UPGRADER_ROLE, deployer.address);
    
    logger.info(`${deployer.address}:`);
    logger.info(`- DEFAULT_ADMIN_ROLE: ${hasDefaultAdmin ? '✅' : '❌'}`);
    logger.info(`- ADMIN_ROLE: ${hasAdmin ? '✅' : '❌'}`);
    logger.info(`- UPGRADER_ROLE: ${hasUpgrader ? '✅' : '❌'}`);
    
    // 验证关键功能的权限
    logger.info('\n=== 关键功能权限矩阵 ===');
    
    const functionsToCheck = [
      { name: 'setImplementationTemplate', role: 'ADMIN_ROLE' },
      { name: 'createSpender', role: 'ADMIN_ROLE' },
      { name: 'setImplementationTemplate', role: 'ADMIN_ROLE' },
      { name: 'updateBatchLimit', role: 'ADMIN_ROLE' },
      { name: 'batchUpgradeAllSpenders', role: 'UPGRADER_ROLE' },
      { name: 'upgradeSpender', role: 'UPGRADER_ROLE' },
      { name: 'upgradeSpenderWithData', role: 'UPGRADER_ROLE' },
      { name: 'batchUpgradeSpenders', role: 'UPGRADER_ROLE' },
    ];
    
    for (const func of functionsToCheck) {
      const selector = ethers.id(func.name).slice(0, 10); // 取函数选择器
      logger.info(`${func.name} (${selector}):`);
      logger.info(`- 要求角色: ${func.role}`);
      
      // 此处只能人工确认，因为我们无法在这个脚本中直接测试函数访问控制
      logger.info(`- 请检查合约中 ${func.name} 函数是否有 onlyRole(${func.role}) 修饰符`);
    }
    
    // 检查当前已注册的代理节点
    logger.info('\n=== 检查已注册代理节点 ===');
    
    const spenderCount = await factory.getSpenderCount();
    logger.info(`当前注册节点数量: ${spenderCount.toString()}`);
    
    if (Number(spenderCount) > 0) {
      const allSpenders = await factory.getAllSpenders();
      logger.info(`节点地址列表: ${allSpenders.join(', ')}`);
      
      for (let i = 0; i < Math.min(allSpenders.length, 5); i++) {
        const proxyAddr = allSpenders[i];
        try {
          // Shared layout views exist on EmptyLogic / DataNode / SyncEngineV2.
          const proxy = await ethers.getContractAt('EmptyLogic', proxyAddr);
          const owner = await proxy.owner();
          const proxyFactoryAddr = await proxy.factory();

          logger.info(`\n代理 ${i + 1}: ${proxyAddr}`);
          logger.info(`- 所有者: ${owner}`);
          logger.info(`- 工厂: ${proxyFactoryAddr}`);

          // DataNode exposes canUpgrade(); SyncEngine/EmptyLogic use factory-gated UUPS only.
          let canUpgradeNote = 'N/A (no canUpgrade on current impl)';
          try {
            const dataNode = await ethers.getContractAt('DataNode', proxyAddr);
            const factoryCanUpgrade = await dataNode.canUpgrade(factoryAddress);
            canUpgradeNote = factoryCanUpgrade
              ? 'factory canUpgrade=true'
              : 'factory canUpgrade=false';
          } catch {
            canUpgradeNote =
              proxyFactoryAddr.toLowerCase() === factoryAddress.toLowerCase()
                ? 'factory field matches (UUPS gated by factory)'
                : 'factory field mismatch';
          }
          logger.info(`- 升级授权: ${canUpgradeNote}`);

          const isRegistered = await factory.isRegistered(proxyAddr);
          logger.info(
            `- 工厂注册状态: ${isRegistered ? '✅ 已注册' : '❌ 未注册'}`
          );

          const mappedOwner = await factory.userToSpender(owner);
          logger.info(
            `- 所有者映射状态: ${
              mappedOwner === proxyAddr ? '✅ 正确' : '❌ 错误'
            }`
          );
        } catch (e) {
          logger.error(
            `检查代理 ${proxyAddr} 时出错: ${
              e instanceof Error ? e.message : String(e)
            }`
          );
        }
      }
    } else {
      logger.info('未找到已注册的代理节点，请先创建节点');
    }
    
    // 总结安全建议
    logger.info('\n===== 系统权限安全建议 =====');
    logger.info('1. 确保关键角色(DEFAULT_ADMIN_ROLE, ADMIN_ROLE, UPGRADER_ROLE)已分配给可信账户');
    logger.info('2. 生产环境中，建议将管理权限分配给多签钱包');
    logger.info('3. 确认部署账户持有的所有不必要权限已被撤销');
    logger.info('4. 验证工厂合约是否被所有代理节点正确授权可执行升级');
    logger.info('5. 确认每个代理节点的所有者映射正确，避免用户混淆');
    
  } catch (error) {
    logger.error(`权限检查失败: ${error instanceof Error ? error.message : String(error)}`);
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