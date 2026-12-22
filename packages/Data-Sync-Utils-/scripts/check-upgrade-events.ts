import { ethers, network } from 'hardhat';
import fs from 'fs';
import path from 'path';

function loadFactoryAddress(): string {
  if (process.env.FACTORY_ADDRESS) {
    return process.env.FACTORY_ADDRESS;
  }
  const deploymentFilePath = path.resolve(
    __dirname,
    `../deployments/${network.name}-deployment.json`
  );
  if (!fs.existsSync(deploymentFilePath)) {
    throw new Error(
      '未设置 FACTORY_ADDRESS，且找不到 deployments 部署文件'
    );
  }
  const deploymentData = JSON.parse(
    fs.readFileSync(deploymentFilePath, 'utf8')
  ) as { spenderFactory?: string };
  if (!deploymentData.spenderFactory) {
    throw new Error('部署文件缺少 spenderFactory');
  }
  return deploymentData.spenderFactory;
}

async function main() {
  console.log('当前环境: NODE_ENV =', process.env.NODE_ENV);
  console.log(
    '当前环境:',
    process.env.NODE_ENV || 'development',
    `(${network.name})`
  );

  const factoryAddress = loadFactoryAddress();
  console.log('[INFO] 开始检查工厂合约升级事件...');
  console.log('[INFO] 工厂合约地址:', factoryAddress);

  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress
  );

  const allSpenders = await factory.getAllSpenders();
  console.log('[INFO] 找到', allSpenders.length, '个节点');

  const defaultTarget = await factory.implementationTemplate();
  console.log('[INFO] 默认升级目标:', defaultTarget);

  const latestBlock = await ethers.provider.getBlock('latest');
  if (!latestBlock) {
    throw new Error('无法获取最新区块');
  }

  const fromBlock = Math.max(0, latestBlock.number - 100);
  console.log('[INFO] 查询区块范围:', fromBlock, '至', latestBlock.number);

  const filter = factory.filters.SpenderUpgraded();
  const events = await factory.queryFilter(
    filter,
    fromBlock,
    latestBlock.number
  );

  console.log('\n=== 升级事件 ===');
  console.log('找到', events.length, '个升级事件');

  for (const event of events) {
    if (!event.args) continue;

    console.log('\n事件详情:');
    console.log('- 区块号:', event.blockNumber);
    console.log('- 交易哈希:', event.transactionHash);
    console.log('- 代理地址:', event.args.proxy);
    console.log('- 新实现地址:', event.args.newImplementation);
    console.log('- 初始化数据:', event.args.data);
  }

  const failFilter = factory.filters.UpgradeFailed();
  const failEvents = await factory.queryFilter(
    failFilter,
    fromBlock,
    latestBlock.number
  );

  console.log('\n=== 升级失败事件 ===');
  console.log('找到', failEvents.length, '个失败事件');

  for (const event of failEvents) {
    if (!event.args) continue;

    console.log('\n失败事件详情:');
    console.log('- 区块号:', event.blockNumber);
    console.log('- 交易哈希:', event.transactionHash);
    console.log('- 代理地址:', event.args.proxy);
    console.log('- 失败原因:', event.args.reason);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
