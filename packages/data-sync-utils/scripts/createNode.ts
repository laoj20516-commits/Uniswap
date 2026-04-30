import { viem } from 'hardhat';
import { Address } from 'viem';
import { contractsConfig, ContractType } from './contracts-config';

async function main() {
  try {
    // 初始化合约配置模块
    await contractsConfig.initialize();
    
    const [walletClient] = await viem.getWalletClients();
    const publicClient = await viem.getPublicClient();
    
    process.stdout.write(`操作员: ${walletClient.account.address}\n`);
    
    // 使用合约配置模块获取工厂地址
    const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
    process.stdout.write(`使用工厂地址: ${factoryAddress}\n`);
    
    // 获取工厂合约
    const factory = await viem.getContractAt(
      'SyncNodeFactory',
      factoryAddress
    );
    
    process.stdout.write('创建数据节点...\n');
    
    // 创建数据节点
    const tx = await factory.write.createSpender([walletClient.account.address]);
    const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });
    
    process.stdout.write('数据节点创建成功\n');
    process.stdout.write(`交易哈希: ${receipt.transactionHash}\n`);
    
    // 获取所有数据节点
    const allSpenders = await factory.read.getAllSpenders() as Address[];
    process.stdout.write(`所有数据节点: ${allSpenders.join(', ')}\n`);
  } catch (error) {
    process.stderr.write(`错误: ${error}\n`);
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    process.stderr.write(`错误: ${error}\n`);
    process.exit(1);
  });