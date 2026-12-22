import fs from 'fs';
import path from 'path';
import { ethers, network } from 'hardhat';
import { getAddress, isAddress } from 'ethers';
import { readNodeOwnership } from '../utils/node-ops-policy';

function loadFactoryAddress(): string {
  const fromEnv = process.env.FACTORY_ADDRESS?.trim();
  if (fromEnv) {
    if (!isAddress(fromEnv)) throw new Error(`FACTORY_ADDRESS is not a valid address: ${fromEnv}`);
    return getAddress(fromEnv);
  }
  const deploymentFile = path.resolve(__dirname, `../deployments/${network.name}-deployment.json`);
  if (!fs.existsSync(deploymentFile)) {
    throw new Error(`未设置 FACTORY_ADDRESS，且缺少 ${path.relative(process.cwd(), deploymentFile)}`);
  }
  const record = JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) as { spenderFactory?: unknown };
  if (typeof record.spenderFactory !== 'string' || !isAddress(record.spenderFactory)) {
    throw new Error(`${path.relative(process.cwd(), deploymentFile)} 没有有效的 spenderFactory`);
  }
  return getAddress(record.spenderFactory);
}

async function main(): Promise<void> {
  const factoryAddress = loadFactoryAddress();
  if ((await ethers.provider.getCode(factoryAddress)) === '0x') {
    throw new Error(`工厂 ${factoryAddress} 在 ${network.name} 上没有合约代码（链是否已重启？请重新部署）`);
  }
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const fromEnv = process.env.NODE_ADDRESS?.trim();
  const nodes = fromEnv ? [fromEnv] : await factory.getAllSpenders();
  if (nodes.length === 0) {
    throw new Error(`工厂 ${factoryAddress} 下没有节点`);
  }

  console.log(`网络: ${network.name}`);
  console.log(`工厂: ${factoryAddress}`);
  for (const node of nodes) {
    if (!isAddress(node)) throw new Error(`NODE_ADDRESS is not a valid address: ${node}`);
    const ownership = await readNodeOwnership(ethers.provider, node);
    const ownerIsContract = (await ethers.provider.getCode(ownership.owner)) !== '0x';
    console.log(`\n节点: ${ownership.node}`);
    console.log(`  owner: ${ownership.owner} (${ownerIsContract ? '合约，如 Safe 多签' : '普通钱包 EOA'})`);
    console.log(`  ops:   ${ownership.ops}`);
    console.log(`  owner 与 ops 已分离: ${ownership.separated}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
