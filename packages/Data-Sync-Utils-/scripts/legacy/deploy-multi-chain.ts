import type { Log, LogDescription } from 'ethers';
import { ethers, network } from '../../src/hardhat-singleton';
import fs from 'fs';
import path from 'path';
import { assertLegacyExecutionAllowed } from './guard';

/**
 * 多链部署脚本 - 支持主网和各类测试网
 * 包含:
 * 1. 初始实现合约部署
 * 2. 工厂合约部署
 * 3. 测试节点创建
 * 4. 部署结果存储
 */
async function main(): Promise<{
  network: string;
  timestamp: string;
  contracts: {
    EmptyLogic: string;
    SyncNodeFactory: string;
    SyncEngineV2: string;
  };
  deployer: string;
}> {
  await assertLegacyExecutionAllowed('Legacy multi-chain deployment');
  console.log(`开始在 ${network.name} 网络上部署合约...`);
  
  const [deployer] = await ethers.getSigners();
  console.log(`部署账户: ${deployer.address}`);
  console.log(`账户余额: ${ethers.formatEther(await ethers.provider.getBalance(deployer.address))} ETH`);

  // 1. 部署初始逻辑合约 (EmptyLogic)
  console.log('正在部署 EmptyLogic...');
  const EmptyLogicFactory = await ethers.getContractFactory('EmptyLogic');
  const emptyLogic = await EmptyLogicFactory.deploy();
  await emptyLogic.waitForDeployment();
  const emptyLogicAddress = await emptyLogic.getAddress();
  console.log(`EmptyLogic 已部署: ${emptyLogicAddress}`);

  // 2. 部署 SyncNodeFactory
  console.log('正在部署 SyncNodeFactory...');
  const SyncNodeFactoryFactory = await ethers.getContractFactory('SyncNodeFactory');
  const factory = await SyncNodeFactoryFactory.deploy(emptyLogicAddress, deployer.address, deployer.address);
  await factory.waitForDeployment();
  const factoryAddress = await factory.getAddress();
  console.log(`SyncNodeFactory 已部署: ${factoryAddress}`);

  // 3. 部署 SyncEngineV2 作为将来的升级目标
  console.log('正在部署 SyncEngineV2...');
  const SyncEngineV2Factory = await ethers.getContractFactory('SyncEngineV2');
  const syncEngine = await SyncEngineV2Factory.deploy(ethers.ZeroAddress);
  await syncEngine.waitForDeployment();
  const syncEngineAddress = await syncEngine.getAddress();
  console.log(`SyncEngineV2 已部署: ${syncEngineAddress}`);

  // 4. 审批并设置升级目标
  console.log('审批并设置升级目标...');
  await (await factory.approveImplementation(syncEngineAddress, 2)).wait();
  const setTx = await factory.setImplementationTemplate(syncEngineAddress);
  await setTx.wait();
  console.log('升级目标已设置');

  // 5. 创建测试节点 (可选，生产环境可以注释掉)
  if (network.name !== 'mainnet' && network.name !== 'ethereum') {  // 非主网环境
    try {
      console.log('创建测试节点...');
      const createTx = await factory.createSpender(deployer.address);
      const receipt = await createTx.wait();
      
      // 从事件中提取代理地址
      const spenderCreatedEvent = receipt?.logs
        .map((log: Log) => {
          try {
            return factory.interface.parseLog({
              topics: [...log.topics],
              data: log.data,
            });
          } catch {
            return null;
          }
        })
        .find((parsed: LogDescription | null): parsed is LogDescription => parsed?.name === 'SpenderCreated');
      
      if (spenderCreatedEvent) {
        const proxyAddress = spenderCreatedEvent.args[1];
        console.log(`测试节点已创建: ${proxyAddress}`);
        
        // 升级测试节点
        console.log('升级测试节点...');
        const upgradeTx = await factory.upgradeSpender(proxyAddress);
        await upgradeTx.wait();
        
        // 验证升级结果
        const upgradedProxy = await ethers.getContractAt('SyncEngineV2', proxyAddress);
        const version = await upgradedProxy.version();
        console.log(`测试节点已升级，版本: ${version}`);
      }
    } catch (error) {
      console.error('测试节点创建失败:', error);
    }
  }

  // 6. 保存部署信息
  const deploymentInfo = {
    network: network.name,
    timestamp: new Date().toISOString(),
    contracts: {
      EmptyLogic: emptyLogicAddress,
      SyncNodeFactory: factoryAddress,
      SyncEngineV2: syncEngineAddress
    },
    deployer: deployer.address
  };

  // 确保部署目录存在
  const deploymentsDir = path.join(__dirname, '../deployments');
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir, { recursive: true });
  }

  // 写入部署信息
  const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
  fs.writeFileSync(
    deploymentFile,
    JSON.stringify(deploymentInfo, null, 2)
  );
  console.log(`部署信息已保存至: ${deploymentFile}`);

  // 7. 输出验证信息
  console.log('\n部署完成! 验证命令如下:');
  console.log(`npx hardhat verify --network ${network.name} ${emptyLogicAddress}`);
  console.log(
    `npx hardhat verify --network ${network.name} ${factoryAddress} ${emptyLogicAddress} ${deployer.address}`
  );
  console.log(`npx hardhat verify --network ${network.name} ${syncEngineAddress}`);

  // 8. 输出前端集成信息
  console.log('\n前端集成:');
  console.log(`工厂地址: ${factoryAddress}`);
  console.log(`初始实现: ${emptyLogicAddress}`);
  console.log(`升级目标: ${syncEngineAddress}`);
  
  return deploymentInfo;
}

// 执行部署
if (require.main === module) {
  main().catch((error) => {
    console.error('部署失败:', error);
    process.exitCode = 1;
  });
}

export default main;