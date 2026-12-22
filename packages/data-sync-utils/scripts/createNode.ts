import hre from 'hardhat';
import {
  type Address,
  type Hash,
  type Log,
  decodeEventLog,
  getAddress,
  isAddress,
  parseAbiItem,
  toEventSelector,
  zeroAddress,
} from 'viem';
import { contractsConfig, ContractType } from './contracts-config';

/**
 * 与 SyncNodeFactory.SpenderCreated 一致。
 *
 * createSpender 流程（合约真实顺序）：
 * 1. new TransparentUpgradeableProxy(impl, proxyAdmin, initialize(owner))
 * 2. proxy 内 delegatecall：`__Ownable_init()` → owner=msg.sender(=factory)，再 `_transferOwnership(owner)`
 *    因此 receipt 里会先出现 proxy 发出的 OwnershipTransferred(0, factory) / (factory, owner)
 * 3. factory 写入 userToSpender[owner]=proxy、allSpenders.push(proxy)
 * 4. factory 发出 SpenderCreated(owner, proxy)
 *
 * OwnershipTransferred 与 SpenderCreated 都是两个 indexed address；对任意 log 做宽松
 * decodeEventLog 会把第 1 条 Ownable 事件误读成 SpenderCreated，spender 变成 factory。
 * 解析必须：优先读 userToSpender；事件仅接受 factory 地址 + topic0=SpenderCreated。
 */
const spenderCreatedEvent = parseAbiItem(
  'event SpenderCreated(address indexed owner, address indexed spender)',
);
const spenderCreatedTopic = toEventSelector(spenderCreatedEvent);

function findSpenderCreatedProxy(logs: Log[], factoryAddress: Address): Address | undefined {
  const factory = factoryAddress.toLowerCase();
  for (const log of logs) {
    if (log.address.toLowerCase() !== factory) {
      continue;
    }
    if (log.topics[0]?.toLowerCase() !== spenderCreatedTopic.toLowerCase()) {
      continue;
    }
    const decoded = decodeEventLog({
      abi: [spenderCreatedEvent],
      data: log.data,
      topics: log.topics,
      strict: true,
    });
    if (decoded.eventName !== 'SpenderCreated') {
      continue;
    }
    const spender = decoded.args.spender;
    if (typeof spender === 'string' && isAddress(spender) && spender.toLowerCase() !== factory) {
      return getAddress(spender);
    }
  }
  return undefined;
}

async function main() {
  try {
    await contractsConfig.initialize();

    const [walletClient] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();

    process.stdout.write(`操作员: ${walletClient.account.address}\n`);

    const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
    process.stdout.write(`使用工厂地址: ${factoryAddress}\n`);

    const factory = await hre.viem.getContractAt('SyncNodeFactory', factoryAddress);

    const owner = walletClient.account.address;
    let proxyAddress: Address | undefined;
    let txHash: Hash | undefined;
    let gasUsed: string | undefined;

    // 合约权威映射：userToSpender[owner]（createSpender 成功后必写）
    const existing = (await factory.read.userToSpender([owner])) as Address;

    if (existing && existing.toLowerCase() !== zeroAddress) {
      process.stdout.write('owner 已有节点，跳过 createSpender\n');
      proxyAddress = getAddress(existing);
    } else {
      process.stdout.write('创建数据节点 (createSpender → TransparentUpgradeableProxy)...\n');

      const tx = (await factory.write.createSpender([owner])) as Hash;
      txHash = tx;
      const receipt = await publicClient.waitForTransactionReceipt({ hash: tx });

      if (receipt.status !== 'success') {
        throw new Error(`createSpender 交易失败: ${receipt.transactionHash}`);
      }

      gasUsed = receipt.gasUsed.toString();

      const mapped = (await factory.read.userToSpender([owner])) as Address;
      if (mapped && mapped.toLowerCase() !== zeroAddress) {
        proxyAddress = getAddress(mapped);
      } else {
        // 回退：仅解析工厂发出的 SpenderCreated（不可扫描 proxy 上的 Ownable 日志）
        proxyAddress = findSpenderCreatedProxy(receipt.logs, factoryAddress);
      }
    }

    const allSpenders = (await factory.read.getAllSpenders()) as Address[];

    if (!proxyAddress) {
      throw new Error(
        '未能解析 proxy：userToSpender[owner] 为空且未找到工厂 SpenderCreated(owner, spender)',
      );
    }

    if (proxyAddress.toLowerCase() === factoryAddress.toLowerCase()) {
      throw new Error(
        `解析到的 proxy 与工厂地址相同 (${proxyAddress})，说明误读了 Ownable OwnershipTransferred`,
      );
    }

    // Hardhat node 不打印工厂内部 new Proxy；脚本补齐部署风格输出
    process.stdout.write('\n');
    process.stdout.write('  Contract deployment: TransparentUpgradeableProxy (via createSpender)\n');
    process.stdout.write(`  Contract address:    ${proxyAddress}\n`);
    if (txHash) {
      process.stdout.write(`  Transaction:         ${txHash}\n`);
    }
    process.stdout.write(`  From:                ${owner}\n`);
    process.stdout.write(`  Factory:             ${factoryAddress}\n`);
    if (gasUsed) {
      process.stdout.write(`  Gas used:            ${gasUsed}\n`);
    }
    process.stdout.write('\n');
    process.stdout.write(`proxy 地址 (请 approve / 调用业务接口): ${proxyAddress}\n`);
    process.stdout.write(`所有数据节点: ${allSpenders.join(', ')}\n`);

    await contractsConfig.updateDeploymentData({
      proxyAddress,
      dataNode: proxyAddress,
    });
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
