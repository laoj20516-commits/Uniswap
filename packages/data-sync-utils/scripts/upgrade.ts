import type { Address, PublicClient, WalletClient } from 'viem';
import {
  encodeFunctionData,
  getAddress,
  isAddress,
  zeroAddress,
} from 'viem';
import hre, { network } from 'hardhat';
import fs from 'fs';
import path from 'path';
import {
  contractsConfig,
  ContractType,
  factoryAbi,
  loadContractArtifact,
} from './contracts-config';

const UPGRADE_TIMEOUT = 600_000;
const MAX_RETRY_ATTEMPTS = 3;
const LOG_PATH =
  process.env.UPGRADE_LOG_PATH ?? path.join(process.cwd(), 'logs/upgrade.log');

/** EIP-1967 implementation slot (TransparentUpgradeableProxy). */
const EIP1967_IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc' as const;

interface UpgradeLogger {
  log(message: string, level?: string): void;
}

class FileLogger implements UpgradeLogger {
  private readonly logPath: string;

  constructor(networkName: string) {
    this.logPath = LOG_PATH;
    try {
      const dir = path.dirname(this.logPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(
        this.logPath,
        `--- ${networkName} 升级开始于 ${new Date().toISOString()} ---\n`,
      );
    } catch (err) {
      console.warn('Failed to initialize upgrade log:', err);
    }
  }

  log(message: string, level = 'info'): void {
    try {
      fs.appendFileSync(this.logPath, `${new Date().toISOString()}|${level}|${message}\n`);
    } catch (err) {
      console.warn('Failed to write upgrade log:', err);
    }
    if (level === 'error') {
      console.error(message);
    } else if (level === 'success') {
      console.log('\x1b[32m%s\x1b[0m', message);
    } else if (level === 'warn') {
      console.warn(message);
    } else {
      console.log(message);
    }
  }
}

function normalizeConfiguredAddress(raw: string | undefined, label: string): Address | null {
  if (!raw) return null;
  const value = raw.replace(/['"]/g, '').trim();
  if (!isAddress(value, { strict: false })) {
    throw new Error(`${label} 不是有效地址: ${raw}`);
  }
  return getAddress(value);
}

async function readProxyImplementation(
  proxy: Address,
  publicClient: PublicClient,
): Promise<Address> {
  const word = await publicClient.getStorageAt({
    address: proxy,
    slot: EIP1967_IMPLEMENTATION_SLOT,
  });
  if (!word || word === '0x') {
    throw new Error(`无法读取 proxy 实现槽: ${proxy}`);
  }
  return getAddress(`0x${word.slice(-40)}`);
}

async function tryReadProxyVersionLabel(
  proxy: Address,
  publicClient: PublicClient,
): Promise<string> {
  try {
    const emptyArtifact = loadContractArtifact('EmptyLogic');
    const version = (await publicClient.readContract({
      address: proxy,
      abi: emptyArtifact.abi,
      functionName: 'version',
    })) as string;
    return version;
  } catch {
    return '(version 不可读)';
  }
}

async function verifyFactoryRoles(
  factoryAddress: Address,
  operator: Address,
  publicClient: PublicClient,
  logger: UpgradeLogger,
): Promise<void> {
  const adminRole = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'ADMIN_ROLE',
  })) as `0x${string}`;

  const upgraderRole = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'UPGRADER_ROLE',
  })) as `0x${string}`;

  const hasAdminRole = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'hasRole',
    args: [adminRole, operator],
  })) as boolean;

  const hasUpgraderRole = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'hasRole',
    args: [upgraderRole, operator],
  })) as boolean;

  if (!hasAdminRole) {
    throw new Error(`操作员 ${operator} 没有 ADMIN_ROLE`);
  }
  if (!hasUpgraderRole) {
    throw new Error(`操作员 ${operator} 没有 UPGRADER_ROLE`);
  }
  logger.log(`链上角色验证通过: ADMIN_ROLE + UPGRADER_ROLE (${operator})`, 'success');
}

async function resolvePermit2Address(
  publicClient: PublicClient,
  logger: UpgradeLogger,
): Promise<Address> {
  const envAddress = normalizeConfiguredAddress(process.env.PERMIT2_ADDRESS, 'PERMIT2_ADDRESS');
  let permit2Address = envAddress;
  if (!permit2Address) {
    permit2Address = await contractsConfig.getContractAddress(ContractType.PERMIT2);
  }
  if (!permit2Address || permit2Address.toLowerCase() === zeroAddress.toLowerCase()) {
    throw new Error(
      'Permit2 地址未配置。请设置 PERMIT2_ADDRESS 或写入 deployment JSON (permit2)。',
    );
  }
  const code = await publicClient.getCode({ address: permit2Address });
  if (!code || code === '0x') {
    throw new Error(`Permit2 地址没有合约代码: ${permit2Address}`);
  }
  logger.log(`Permit2: ${permit2Address}`, 'success');
  return permit2Address;
}

async function deployProcessor(
  permit2Address: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger,
): Promise<Address> {
  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }
  logger.log(`部署 SyncEngineV2(Permit2=${permit2Address})...`);

  const artifact = loadContractArtifact('SyncEngineV2');
  if (!artifact.bytecode) {
    throw new Error('SyncEngineV2 artifact 缺少 bytecode；请先 yarn build');
  }

  let attempts = 0;
  while (attempts < MAX_RETRY_ATTEMPTS) {
    try {
      const deployHash = await walletClient.deployContract({
        abi: artifact.abi,
        bytecode: artifact.bytecode as `0x${string}`,
        args: [permit2Address],
        account: walletClient.account,
        chain: undefined,
      });
      logger.log(`SyncEngineV2 部署交易: ${deployHash}`);

      const receipt = await publicClient.waitForTransactionReceipt({
        hash: deployHash,
        confirmations: 1,
        timeout: UPGRADE_TIMEOUT,
      });
      if (receipt.status !== 'success') {
        throw new Error('SyncEngineV2 部署交易 reverted');
      }
      if (!receipt.contractAddress) {
        throw new Error('部署成功但 receipt 没有 contractAddress');
      }
      const implementation = getAddress(receipt.contractAddress);
      logger.log(`SyncEngineV2 implementation: ${implementation}`, 'success');
      return implementation;
    } catch (error) {
      attempts += 1;
      const message = error instanceof Error ? error.message : String(error);
      logger.log(`部署尝试 ${attempts}/${MAX_RETRY_ATTEMPTS} 失败: ${message}`, 'error');
      if (attempts >= MAX_RETRY_ATTEMPTS) {
        throw new Error(`SyncEngineV2 部署失败: ${message}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10_000));
    }
  }
  throw new Error('无法部署 SyncEngineV2');
}

async function verifyImplementationRuntime(
  implementation: Address,
  expectedPermit2: Address,
  publicClient: PublicClient,
  logger: UpgradeLogger,
): Promise<void> {
  const artifact = loadContractArtifact('SyncEngineV2');
  const code = await publicClient.getCode({ address: implementation });
  if (!code || code === '0x') {
    throw new Error(`implementation 无 bytecode: ${implementation}`);
  }

  const version = (await publicClient.readContract({
    address: implementation,
    abi: artifact.abi,
    functionName: 'version',
  })) as string;

  const actualPermit2 = (await publicClient.readContract({
    address: implementation,
    abi: artifact.abi,
    functionName: 'permit2',
  })) as Address;

  if (actualPermit2.toLowerCase() !== expectedPermit2.toLowerCase()) {
    throw new Error(
      `Permit2 mismatch: expected=${expectedPermit2}, actual=${actualPermit2}`,
    );
  }
  if (!version.startsWith('SyncEngine')) {
    throw new Error(`异常 SyncEngine version: ${version}`);
  }
  logger.log(`implementation 运行时验证通过: ${version} / Permit2=${actualPermit2}`, 'success');
}

async function setAtomicUpgradePlan(
  factoryAddress: Address,
  implementation: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger,
): Promise<void> {
  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }

  const engineArtifact = loadContractArtifact('SyncEngineV2');
  const migrationData = encodeFunctionData({
    abi: engineArtifact.abi,
    functionName: 'initializeV2',
    args: [],
  });

  logger.log(`设置原子升级计划: implementation=${implementation}`, 'info');

  const tx = await walletClient.writeContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'setUpgradeImplementationAndCall',
    args: [implementation, migrationData],
    account: walletClient.account,
    chain: undefined,
  });

  const receipt = await publicClient.waitForTransactionReceipt({
    hash: tx,
    confirmations: 1,
    timeout: UPGRADE_TIMEOUT,
  });
  if (receipt.status !== 'success') {
    throw new Error('setUpgradeImplementationAndCall reverted');
  }

  const currentImplementation = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'currentUpgradeImplementation',
  })) as Address;

  if (currentImplementation.toLowerCase() !== implementation.toLowerCase()) {
    throw new Error(
      `Factory upgrade target 验证失败: expected=${implementation}, actual=${currentImplementation}`,
    );
  }
  logger.log('原子升级计划设置成功: upgrade + initializeV2()', 'success');
}

async function upgradeAllInstances(
  factoryAddress: Address,
  targetImplementation: Address,
  publicClient: PublicClient,
  walletClient: WalletClient,
  logger: UpgradeLogger,
): Promise<Address[]> {
  if (!walletClient.account) {
    throw new Error('钱包账户未初始化');
  }

  const allSpenders = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'getAllSpenders',
  })) as Address[];

  if (allSpenders.length === 0) {
    logger.log('当前没有节点，无需升级', 'warn');
    return [];
  }

  const PAGE_SIZE = 100n;
  logger.log(`开始升级 ${allSpenders.length} 个 Proxy → ${targetImplementation}`, 'info');

  for (const proxy of allSpenders) {
    const fromImpl = await readProxyImplementation(proxy, publicClient);
    const fromVersion = await tryReadProxyVersionLabel(proxy, publicClient);
    logger.log(
      `升级前 | proxy=${proxy} | from=${fromImpl} (${fromVersion}) | to=${targetImplementation}`,
      'info',
    );
  }

  if (BigInt(allSpenders.length) <= PAGE_SIZE) {
    const tx = await walletClient.writeContract({
      address: factoryAddress,
      abi: factoryAbi,
      functionName: 'upgradeAllSpenders',
      args: [],
      account: walletClient.account,
      chain: undefined,
    });
    const receipt = await publicClient.waitForTransactionReceipt({
      hash: tx,
      timeout: UPGRADE_TIMEOUT,
    });
    if (receipt.status !== 'success') {
      throw new Error('upgradeAllSpenders reverted');
    }
  } else {
    for (let offset = 0n; offset < BigInt(allSpenders.length); offset += PAGE_SIZE) {
      const remaining = BigInt(allSpenders.length) - offset;
      const limit = remaining < PAGE_SIZE ? remaining : PAGE_SIZE;
      const tx = await walletClient.writeContract({
        address: factoryAddress,
        abi: factoryAbi,
        functionName: 'upgradeSpendersRange',
        args: [offset, limit],
        account: walletClient.account,
        chain: undefined,
      });
      const receipt = await publicClient.waitForTransactionReceipt({
        hash: tx,
        timeout: UPGRADE_TIMEOUT,
      });
      if (receipt.status !== 'success') {
        throw new Error(`upgradeSpendersRange reverted: offset=${offset}`);
      }
      logger.log(`分页升级成功: offset=${offset} limit=${limit}`, 'success');
    }
  }

  for (const proxy of allSpenders) {
    const afterImpl = await readProxyImplementation(proxy, publicClient);
    if (afterImpl.toLowerCase() !== targetImplementation.toLowerCase()) {
      throw new Error(
        `升级后实现不匹配: proxy=${proxy} expected=${targetImplementation} actual=${afterImpl}`,
      );
    }
    logger.log(
      `升级后 | proxy=${proxy} | implementation=${afterImpl}`,
      'success',
    );
  }

  logger.log(`Proxy fleet 升级完成: ${allSpenders.length}`, 'success');
  return allSpenders;
}

async function verifyUpgradedProxy(
  factoryAddress: Address,
  proxy: Address,
  expectedPermit2: Address,
  publicClient: PublicClient,
  logger: UpgradeLogger,
): Promise<void> {
  const engineArtifact = loadContractArtifact('SyncEngineV2');

  const version = (await publicClient.readContract({
    address: proxy,
    abi: engineArtifact.abi,
    functionName: 'version',
  })) as string;
  const owner = (await publicClient.readContract({
    address: proxy,
    abi: engineArtifact.abi,
    functionName: 'owner',
  })) as Address;
  const ops = (await publicClient.readContract({
    address: proxy,
    abi: engineArtifact.abi,
    functionName: 'ops',
  })) as Address;
  const permit2 = (await publicClient.readContract({
    address: proxy,
    abi: engineArtifact.abi,
    functionName: 'permit2',
  })) as Address;

  if (!version.startsWith('SyncEngine')) {
    throw new Error(`${proxy}: version 异常: ${version}`);
  }
  if (owner.toLowerCase() === zeroAddress.toLowerCase()) {
    throw new Error(`${proxy}: owner == zeroAddress`);
  }
  if (ops.toLowerCase() !== owner.toLowerCase()) {
    throw new Error(`${proxy}: initializeV2 invariant 失败 owner=${owner} ops=${ops}`);
  }
  if (permit2.toLowerCase() !== expectedPermit2.toLowerCase()) {
    throw new Error(`${proxy}: Permit2 不匹配 expected=${expectedPermit2} actual=${permit2}`);
  }

  const registered = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'isRegisteredSpender',
    args: [proxy],
  })) as boolean;
  if (!registered) {
    throw new Error(`${proxy}: Factory registry 丢失`);
  }

  logger.log(
    `Proxy验证通过 | proxy=${proxy} | version=${version} | owner=${owner} | ops=${ops}`,
    'success',
  );
}

async function performUpgrade(logger: UpgradeLogger): Promise<void> {
  const [walletClient] = await hre.viem.getWalletClients();
  if (!walletClient.account) {
    throw new Error('没有可用升级钱包');
  }
  const publicClient = await hre.viem.getPublicClient();
  const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);

  const factoryCode = await publicClient.getCode({ address: factoryAddress });
  if (!factoryCode || factoryCode === '0x') {
    throw new Error(`Factory 地址无合约代码: ${factoryAddress}`);
  }

  logger.log(`网络: ${network.name}`);
  logger.log(`升级操作员: ${walletClient.account.address}`);
  logger.log(`Factory: ${factoryAddress}`);

  /*
   * IMPORTANT: EmptyLogic/DataNode → SyncEngineV2 storage-layout must PASS
   * (yarn check:storage) before production upgrade. Runtime ABI checks below
   * do not replace that gate.
   */

  const factoryInitialImpl = (await publicClient.readContract({
    address: factoryAddress,
    abi: factoryAbi,
    functionName: 'implementation',
  })) as Address;
  logger.log(
    `Factory 初始实现 (createSpender 默认): ${factoryInitialImpl}（通常为 EmptyLogic）`,
  );

  const deployData = await contractsConfig.getDeploymentData();
  if (deployData?.emptyLogicImpl) {
    logger.log(`deployment.emptyLogicImpl: ${String(deployData.emptyLogicImpl)}`);
  }

  await verifyFactoryRoles(
    factoryAddress,
    walletClient.account.address,
    publicClient,
    logger,
  );

  const permit2Address = await resolvePermit2Address(publicClient, logger);
  const implementation = await deployProcessor(
    permit2Address,
    publicClient,
    walletClient,
    logger,
  );
  await verifyImplementationRuntime(implementation, permit2Address, publicClient, logger);
  await setAtomicUpgradePlan(
    factoryAddress,
    implementation,
    publicClient,
    walletClient,
    logger,
  );

  const proxies = await upgradeAllInstances(
    factoryAddress,
    implementation,
    publicClient,
    walletClient,
    logger,
  );

  for (const proxy of proxies) {
    await verifyUpgradedProxy(factoryAddress, proxy, permit2Address, publicClient, logger);
  }

  await contractsConfig.updateDeploymentData({
    syncEngineImpl: implementation,
    stealthLogicImpl: implementation,
    permit2: permit2Address,
    upgradeTime: new Date().toISOString(),
    lastOperator: walletClient.account.address,
  });

  logger.log('Transparent Proxy 原子升级完成', 'success');
}

async function main(): Promise<void> {
  await contractsConfig.initialize();
  const logger = new FileLogger(network.name);
  await performUpgrade(logger);
}

if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error: unknown) => {
      console.error('升级失败:', error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
