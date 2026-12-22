import { viem, network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import { getAddress, type Address, type Hex } from 'viem';

const ERC1967_IMPL_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc' as const;

function loadFactoryAddress(): Address | undefined {
  const fromEnv = process.env.FACTORY_ADDRESS;
  if (fromEnv) {
    return getAddress(fromEnv) as Address;
  }
  const deploymentFilePath = path.resolve(
    __dirname,
    `../deployments/${network.name}-deployment.json`
  );
  if (!fs.existsSync(deploymentFilePath)) {
    return undefined;
  }
  const deploymentData = JSON.parse(
    fs.readFileSync(deploymentFilePath, 'utf8')
  ) as { spenderFactory?: string };
  if (!deploymentData.spenderFactory) {
    return undefined;
  }
  return getAddress(deploymentData.spenderFactory) as Address;
}

async function readProxyImplementation(
  publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>,
  proxy: Address
): Promise<Address> {
  const raw = (await publicClient.getStorageAt({
    address: proxy,
    slot: ERC1967_IMPL_SLOT,
  })) as Hex | undefined;
  if (!raw) {
    throw new Error(`Missing ERC1967 implementation slot for ${proxy}`);
  }
  return getAddress(`0x${raw.slice(-40)}`) as Address;
}

async function main() {
  console.log('当前环境: NODE_ENV =', process.env.NODE_ENV);
  console.log(
    '当前环境:',
    process.env.NODE_ENV || 'development',
    `(${network.name})`
  );

  const factoryAddress = loadFactoryAddress();
  if (!factoryAddress) {
    throw new Error(
      '未设置 FACTORY_ADDRESS，且无法从 deployments/*-deployment.json 读取'
    );
  }

  console.log('[INFO] 开始检查工厂合约...');
  console.log('[INFO] 工厂合约地址:', factoryAddress);

  const [deployer] = await viem.getWalletClients();
  const publicClient = await viem.getPublicClient();
  const factoryContract = await viem.getContractAt(
    'SyncNodeFactory',
    factoryAddress
  );

  console.log('\n=== 工厂合约基本信息 ===');
  const allSpenders = (await factoryContract.read.getAllSpenders()) as Address[];
  console.log('总节点数量:', allSpenders.length);

  const implementationTemplate =
    (await factoryContract.read.implementationTemplate()) as Address;
  console.log('implementationTemplate:', implementationTemplate);

  const batchUpgradeLimit =
    (await factoryContract.read.batchUpgradeLimit()) as bigint;
  console.log('batchUpgradeLimit:', batchUpgradeLimit.toString());

  console.log('\n=== 权限角色信息 ===');
  const DEFAULT_ADMIN_ROLE =
    (await factoryContract.read.DEFAULT_ADMIN_ROLE()) as Hex;
  const ADMIN_ROLE = (await factoryContract.read.ADMIN_ROLE()) as Hex;
  const UPGRADER_ROLE = (await factoryContract.read.UPGRADER_ROLE()) as Hex;
  console.log('DEFAULT_ADMIN_ROLE:', DEFAULT_ADMIN_ROLE);
  console.log('ADMIN_ROLE:', ADMIN_ROLE);
  console.log('UPGRADER_ROLE:', UPGRADER_ROLE);

  const deployerAddress = deployer.account.address;
  console.log('\n=== 当前签名者权限检查 ===');
  console.log('签名者地址:', deployerAddress);
  console.log(
    '是否有 DEFAULT_ADMIN:',
    await factoryContract.read.hasRole([DEFAULT_ADMIN_ROLE, deployerAddress])
  );
  console.log(
    '是否有 ADMIN_ROLE:',
    await factoryContract.read.hasRole([ADMIN_ROLE, deployerAddress])
  );
  console.log(
    '是否有 UPGRADER_ROLE:',
    await factoryContract.read.hasRole([UPGRADER_ROLE, deployerAddress])
  );

  if (allSpenders.length > 0) {
    console.log('\n=== 各节点状态信息 ===');
    const sample = allSpenders.slice(0, Math.min(allSpenders.length, 5));
    for (let i = 0; i < sample.length; i++) {
      const spender = sample[i];
      console.log(`\n节点 ${i + 1}/${allSpenders.length}: ${spender}`);
      try {
        const implementation = await readProxyImplementation(
          publicClient,
          spender
        );
        console.log('  ERC1967 实现:', implementation);

        const canary = (await factoryContract.read.proxyUpgradeTarget([
          spender,
        ])) as Address;
        console.log('  proxyUpgradeTarget:', canary);

        try {
          const engine = await viem.getContractAt('SyncEngineV2', spender);
          const maxBatchSize = (await engine.read.maxBatchSize()) as bigint;
          console.log('  version:', await engine.read.version());
          console.log('  maxBatchSize:', maxBatchSize.toString());
          console.log('  owner:', await engine.read.owner());
          console.log('  ops:', await engine.read.ops());
        } catch {
          try {
            const empty = await viem.getContractAt('EmptyLogic', spender);
            const maxBatchSize = (await empty.read.maxBatchSize()) as bigint;
            console.log('  version:', await empty.read.version());
            console.log('  maxBatchSize:', maxBatchSize.toString());
          } catch {
            console.log('  version/ops: 无法通过已知 ABI 读取');
          }
        }
      } catch (error: unknown) {
        console.log(
          '  无法获取节点详细信息:',
          error instanceof Error ? error.message : String(error)
        );
      }
    }
    if (allSpenders.length > sample.length) {
      console.log(
        `\n... 其余 ${allSpenders.length - sample.length} 个节点已省略`
      );
    }
  }

  const chainId = await publicClient.getChainId();
  const blockNumber = await publicClient.getBlockNumber();
  console.log('\n=== 网络信息 ===');
  console.log('网络名称:', network.name);
  console.log('链ID:', chainId);
  console.log('当前区块:', blockNumber);
  console.log('\n工厂合约检查完成!');
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
