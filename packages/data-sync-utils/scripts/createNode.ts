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
import fs from 'fs';
import path from 'path';
import { contractsConfig, ContractType } from './contracts-config';

const LOG_PATH =
  process.env.CREATE_NODE_LOG_PATH ?? path.join(process.cwd(), 'logs/create-node.log');
const RESULTS_DIR =
  process.env.SAVE_RESULTS_DIR?.replace(/['"]/g, '').trim() ||
  path.join(process.cwd(), 'results');

function ensureDir(dir: string): void {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function log(message: string, level: string = 'info'): void {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  if (level === 'error') {
    console.error(entry);
  } else {
    console.log(entry);
  }
  try {
    ensureDir(path.dirname(LOG_PATH));
    fs.appendFileSync(LOG_PATH, `${entry}\n`);
  } catch (err) {
    console.warn('Failed to write create-node log:', err);
  }
}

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
  for (const logEntry of logs) {
    if (logEntry.address.toLowerCase() !== factory) {
      continue;
    }
    if (logEntry.topics[0]?.toLowerCase() !== spenderCreatedTopic.toLowerCase()) {
      continue;
    }
    const decoded = decodeEventLog({
      abi: [spenderCreatedEvent],
      data: logEntry.data,
      topics: logEntry.topics,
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

function writeCreateNodeResult(payload: {
  network: string;
  operator: Address;
  factory: Address;
  proxyAddress: Address;
  txHash?: Hash;
  gasUsed?: string;
  skipped: boolean;
  allSpenders: Address[];
}): void {
  try {
    ensureDir(RESULTS_DIR);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outPath = path.join(RESULTS_DIR, `create-node_${stamp}.json`);
    fs.writeFileSync(outPath, `${JSON.stringify(payload, null, 2)}\n`);
    log(`结果已写入: ${outPath}`, 'info');
  } catch (err) {
    console.warn('Failed to write create-node result:', err);
  }
}

async function main() {
  try {
    ensureDir(path.dirname(LOG_PATH));
    fs.writeFileSync(
      LOG_PATH,
      `--- create-node 开始于 ${new Date().toISOString()} ---\n`,
    );

    await contractsConfig.initialize();

    const [walletClient] = await hre.viem.getWalletClients();
    const publicClient = await hre.viem.getPublicClient();
    const owner = walletClient.account.address;

    log(`操作员: ${owner}`);

    const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
    log(`使用工厂地址: ${factoryAddress}`);

    const factory = await hre.viem.getContractAt('SyncNodeFactory', factoryAddress);

    let proxyAddress: Address | undefined;
    let txHash: Hash | undefined;
    let gasUsed: string | undefined;
    let skipped = false;

    // 合约权威映射：userToSpender[owner]（createSpender 成功后必写）
    const existing = (await factory.read.userToSpender([owner])) as Address;

    if (existing && existing.toLowerCase() !== zeroAddress) {
      log('owner 已有节点，跳过 createSpender', 'warn');
      proxyAddress = getAddress(existing);
      skipped = true;
    } else {
      log('创建数据节点 (createSpender → TransparentUpgradeableProxy)...');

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
    log('Contract deployment: TransparentUpgradeableProxy (via createSpender)');
    log(`Contract address: ${proxyAddress}`);
    if (txHash) {
      log(`Transaction: ${txHash}`);
    }
    log(`From: ${owner}`);
    log(`Factory: ${factoryAddress}`);
    if (gasUsed) {
      log(`Gas used: ${gasUsed}`);
    }
    log(`proxy 地址 (请 approve / 调用业务接口): ${proxyAddress}`);
    log(`所有数据节点: ${allSpenders.join(', ')}`);

    await contractsConfig.updateDeploymentData({
      proxyAddress,
      dataNode: proxyAddress,
    });

    writeCreateNodeResult({
      network: hre.network.name,
      operator: owner,
      factory: factoryAddress,
      proxyAddress,
      txHash,
      gasUsed,
      skipped,
      allSpenders,
    });

    log('create-node 完成', 'success');
  } catch (error) {
    log(`错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exit(1);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    log(`错误: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exit(1);
  });
