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
  console.log('当前环境:', process.env.NODE_ENV, `(${network.name})`);

  const factoryAddress = loadFactoryAddress();
  console.log('[INFO] 开始检查工厂合约权限...');
  console.log('[INFO] 工厂合约地址:', factoryAddress);

  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress
  );

  const UPGRADER_ROLE = await factory.UPGRADER_ROLE();
  const ADMIN_ROLE = await factory.ADMIN_ROLE();
  const DEFAULT_ADMIN_ROLE = await factory.DEFAULT_ADMIN_ROLE();

  console.log('\n=== 角色常量 ===');
  console.log('UPGRADER_ROLE:', UPGRADER_ROLE);
  console.log('ADMIN_ROLE:', ADMIN_ROLE);
  console.log('DEFAULT_ADMIN_ROLE:', DEFAULT_ADMIN_ROLE);

  const implementationTemplate = await factory.implementationTemplate();
  console.log('\n=== 升级模板 ===');
  console.log('implementationTemplate:', implementationTemplate);

  const signers = await ethers.getSigners();
  console.log('\n=== 检查签名者权限 ===');
  for (const signer of signers.slice(0, 5)) {
    const address = await signer.getAddress();
    console.log(`\n检查签名者: ${address}`);
    console.log(
      '- UPGRADER_ROLE:',
      await factory.hasRole(UPGRADER_ROLE, address)
    );
    console.log('- ADMIN_ROLE:', await factory.hasRole(ADMIN_ROLE, address));
    console.log(
      '- DEFAULT_ADMIN_ROLE:',
      await factory.hasRole(DEFAULT_ADMIN_ROLE, address)
    );
  }
  if (signers.length > 5) {
    console.log(`\n... 其余 ${signers.length - 5} 个签名者已省略`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
