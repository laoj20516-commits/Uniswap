/**
 * 节点升级工具
 * 支持单个和批量升级，部署新实现，完整的日志和错误处理
 */

import { ethers, network } from '../src/hardhat-singleton';
import { Interface } from 'ethers';
import type { Signer, TransactionResponse } from 'ethers';
import fs from 'fs';
import path from 'path';
import minimist from 'minimist';
import dotenv from 'dotenv';
import { 
  getActiveEnvironment, 
  getEnvironmentInfo
} from './address-config';
import { Logger } from './utils/logger';
import { getNodeInfo } from './utils/nodeInfo';
import { ContractsConfig } from './utils/contractsConfig';
import {
  assertHardhatSignerWriteAllowed,
  assertHardhatWriteAllowed,
} from './safety/hardhat-write-policy';
import { redactSensitiveValues } from './safety/redact';
import { readDeploymentsFile, type Deployments } from '../utils/deployments';
import {
  ExistingUnresolvedTransactionError,
  TransactionJournal,
  type TransactionRecord,
} from './safety/transaction-journal';
import { SubmittedTransactionUnresolvedError } from './safety/transaction-executor';
import {
  assertNoDowngrade,
  createFactoryUpgradeStateReader,
  planNodeUpgrades,
} from './ops/upgrade-direction';
import {
  createInitializerStateReader,
  describeInitializerStep,
  groupByUpgradeData,
  implementationInitializer,
  initializerPending,
  planNodeInitializers,
  type NodeInitializerStep,
} from './ops/node-initializer';
import { describeNodeReinitializerData } from '../utils/node-reinitializers';
import {
  batchSizeSignerMismatchMessage,
  selectOwnerSigner,
} from './utils/owner-wallet';
import type { Address } from 'viem';

// 加载环境变量
dotenv.config();

// 修改参数解析方式，优先使用环境变量
// 为了向后兼容，仍然支持命令行参数，但建议使用环境变量
const parsedArgs = minimist(process.argv.slice(2), {
  string: ['node', 'owner', 'key', 'batch-size', 'env'],
  boolean: ['all', 'deploy', 'help', 'force', 'dry-run', 'multi'],
  alias: {
    n: 'node',
    o: 'owner',
    k: 'key',
    a: 'all',
    m: 'multi',  // 添加multi别名
    d: 'deploy',
    h: 'help',
    f: 'force',
    b: 'batch-size',
    e: 'env',
    dr: 'dry-run'
  }
});

// 合并环境变量和命令行参数，优先使用环境变量
const args = {
  node: process.env.NODE_ADDRESS ?? parsedArgs.node,
  owner: process.env.NODE_OWNER ?? parsedArgs.owner,
  all: process.env.ALL === 'true' || process.env.MULTI === 'true' || process.env.NODE_MULTI === 'true',
  deploy: process.env.DEPLOY === 'true',
  help: parsedArgs.help ?? false,
  force: process.env.FORCE === 'true',
  'batch-size': process.env.BATCH_SIZE ?? parsedArgs['batch-size'] ?? '50',
  'dry-run': process.env.DRY_RUN === 'true',
  env: process.env.NODE_ENV ?? parsedArgs.env ?? 'development',
  implementation: process.env.UPGRADE_IMPLEMENTATION?.trim() || 'SyncEngineV3',
};

const DEPLOYABLE_IMPLEMENTATIONS = ['SyncEngineV2', 'SyncEngineV3'] as const;
type DeployableImplementation = (typeof DEPLOYABLE_IMPLEMENTATIONS)[number];

function deployableImplementation(name: string): DeployableImplementation {
  const match = DEPLOYABLE_IMPLEMENTATIONS.find(candidate => candidate === name);
  if (!match) {
    throw new Error(
      `UPGRADE_IMPLEMENTATION=${name} is not deployable; use one of ${DEPLOYABLE_IMPLEMENTATIONS.join(', ')}`
    );
  }
  return match;
}

// 打印当前运行模式
console.log(`[配置] 运行模式: ${args.all ? '批量升级' : '单节点升级'}`);
console.log(`[配置] 环境: ${args.env}`);
if (args.deploy) console.log(`[配置] 部署模式: 将部署新实现合约 ${args.implementation}`);
if (args['dry-run']) console.log('[配置] 干运行模式: 仅模拟，不执行实际交易');
if (args.force) console.log('[配置] 强制模式: 即使实现相同也执行升级');

// 显示帮助信息
if (args.help) {
  console.log(`
数据节点升级工具 - 支持单节点升级和批量升级

用法: 
  # 设置环境变量运行（推荐）
  MULTI=true npx hardhat run scripts/upgrade.ts --network <网络名>
  
  # 或使用命令行参数
  npx hardhat run scripts/upgrade.ts --network <网络名> --all

环境变量:
  NODE_ADDRESS             指定要升级的节点地址 (单节点模式)
  NODE_OWNER               指定节点所有者地址
  DEPLOYER_PRIVATE_KEY     通过 Hardhat 网络配置提供部署签名者（禁止命令行传入）
  MULTI 或 ALL 或 NODE_MULTI 设置为true启用批量升级模式
  DEPLOY                   设置为true启用部署新实现
  UPGRADE_IMPLEMENTATION   DEPLOY 时部署的实现: SyncEngineV3 (默认) 或 SyncEngineV2；
                           Factory 审批版本按实现推导 (V2=2, V3=3)
  FORCE                    设置为true启用强制模式
  BATCH_SIZE               设置节点批处理大小 (默认: 50)
  DRY_RUN                  设置为true启用干运行模式
  NODE_ENV                 设置默认环境 (development, testnet, mainnet)
  
  NODE_OWNERS              批量模式下的所有者地址列表（逗号分隔）

Initializer:
  升级时按目标实现自动执行 initializeV2 / initializeV3（读取节点 Initializable 版本，
  只对尚未执行的节点传入对应 data），升级后校验实现地址和 initialized version；
  已在目标实现但 initializer 未执行的节点会被视为需要升级（补执行）。

示例:
  # 升级指定节点
  NODE_ADDRESS=0x123... npx hardhat run scripts/upgrade.ts --network localhost
  
  # 批量升级所有节点
  MULTI=true npx hardhat run scripts/upgrade.ts --network localhost
  
  # 部署新实现并升级所有节点
  MULTI=true DEPLOY=true npx hardhat run scripts/upgrade.ts --network localhost
  
  # 强制升级节点
  NODE_ADDRESS=0x123... FORCE=true npx hardhat run scripts/upgrade.ts --network localhost
  
  # 在特定环境下升级节点
  NODE_ENV=mainnet MULTI=true npx hardhat run scripts/upgrade.ts --network mainnet
  
  # 干运行模式（模拟但不执行实际操作）
  MULTI=true DRY_RUN=true npx hardhat run scripts/upgrade.ts --network localhost
  `);
  process.exit(0);
}

const defaultTransactionJournal = new TransactionJournal();

function transactionOperationId(action: string, values: string[]): string {
  return `${network.name}:${action}:${values.map(value => value.toLowerCase()).join(':')}`;
}

interface TransactionReplacementError {
  code: 'TRANSACTION_REPLACED';
  cancelled: boolean;
  reason: string;
  replacement: TransactionResponse;
  receipt: Awaited<ReturnType<TransactionResponse['wait']>>;
}

function isTransactionReplacementError(
  error: unknown
): error is TransactionReplacementError {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'TRANSACTION_REPLACED' &&
    'replacement' in error &&
    'receipt' in error
  );
}

function isUnresolvedTransactionError(error: unknown): boolean {
  return (
    error instanceof SubmittedTransactionUnresolvedError ||
    error instanceof ExistingUnresolvedTransactionError
  );
}

async function reconcileJournalRecord(
  record: TransactionRecord,
  signer: Signer,
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<Awaited<ReturnType<TransactionResponse['wait']>>> {
  const provider = signer.provider;
  if (!provider) throw new Error('Signer has no provider');

  const originalReceipt = await provider.getTransactionReceipt(record.hash);
  if (originalReceipt) {
    transactionJournal.update(
      record.operationId,
      originalReceipt.status === 1 ? 'confirmed' : 'reverted'
    );
    return originalReceipt;
  }

  const originalTransaction = await provider.getTransaction(record.hash);
  if (originalTransaction) {
    transactionJournal.update(record.operationId, 'submitted', {
      detail: 'Original transaction remains pending',
    });
    throw new ExistingUnresolvedTransactionError(
      transactionJournal.get(record.operationId)!
    );
  }

  if (record.nonce !== undefined) {
    const latestBlock = await provider.getBlockNumber();
    const startBlock = Math.max(
      0,
      record.submittedBlock ?? Math.max(0, latestBlock - 256)
    );
    for (let blockNumber = startBlock; blockNumber <= latestBlock; blockNumber += 1) {
      const block = await provider.getBlock(blockNumber, true);
      const replacement = block?.prefetchedTransactions.find(
        transaction =>
          transaction.nonce === record.nonce &&
          transaction.from.toLowerCase() === record.signerAddress.toLowerCase() &&
          transaction.hash.toLowerCase() !== record.hash.toLowerCase()
      );
      if (!replacement) continue;

      const replacementReceipt = await provider.getTransactionReceipt(
        replacement.hash
      );
      const cancelled =
        replacement.to?.toLowerCase() === record.signerAddress.toLowerCase() &&
        replacement.data === '0x' &&
        replacement.value === 0n;
      const sameOperation =
        replacement.to?.toLowerCase() === record.target?.toLowerCase() &&
        replacement.data.toLowerCase() === record.data?.toLowerCase();
      if (cancelled) {
        transactionJournal.update(record.operationId, 'cancelled', {
          replacementHash: replacement.hash,
        });
      } else if (sameOperation && replacementReceipt) {
        transactionJournal.update(
          record.operationId,
          replacementReceipt.status === 1 ? 'confirmed' : 'reverted',
          { replacementHash: replacement.hash }
        );
        return replacementReceipt;
      } else {
        transactionJournal.update(record.operationId, 'replaced', {
          replacementHash: replacement.hash,
          detail: 'Nonce was consumed by a different transaction',
        });
      }
      throw new SubmittedTransactionUnresolvedError(replacement.hash);
    }

    const consumedNonce = await provider.getTransactionCount(
      record.signerAddress,
      'latest'
    );
    if (consumedNonce > record.nonce) {
      transactionJournal.update(record.operationId, 'unknown', {
        detail: 'Signer nonce was consumed but replacement was not found',
      });
    }
  }

  throw new ExistingUnresolvedTransactionError(
    transactionJournal.get(record.operationId) ?? record
  );
}

async function submitEthersOnce(
  operationId: string,
  action: string,
  signer: Signer,
  submit: () => Promise<TransactionResponse>,
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<NonNullable<Awaited<ReturnType<TransactionResponse['wait']>>>> {
  const provider = signer.provider;
  if (!provider) throw new Error(`${action} signer has no provider`);
  const connectedNetwork = await provider.getNetwork();
  const journalOperationId =
    `${Number(connectedNetwork.chainId)}:${operationId}`;

  const existing = transactionJournal.get(journalOperationId);
  if (existing && (
    existing.status === 'submitted' ||
    existing.status === 'unknown' ||
    existing.status === 'replaced'
  )) {
    const reconciled = await reconcileJournalRecord(existing, signer, transactionJournal);
    if (!reconciled) throw new Error(`${action} reconciliation returned no receipt`);
    return reconciled;
  }

  await assertHardhatSignerWriteAllowed(action, signer);
  const transaction = await submit();
  try {
    transactionJournal.recordSubmitted({
      operationId: journalOperationId,
      action,
      networkName: network.name,
      chainId: Number(connectedNetwork.chainId),
      signerAddress: await signer.getAddress(),
      hash: transaction.hash,
      nonce: transaction.nonce,
      submittedBlock: transaction.blockNumber ?? await provider.getBlockNumber(),
      target: transaction.to ?? undefined,
      data: transaction.data,
    });
  } catch (error) {
    console.error(
      `${action} was submitted as ${transaction.hash}, but its journal record could not be persisted`,
      error
    );
    throw new SubmittedTransactionUnresolvedError(transaction.hash);
  }

  try {
    const receipt = await transaction.wait();
    if (!receipt) {
      transactionJournal.update(journalOperationId, 'unknown', {
        detail: 'wait() returned no receipt',
      });
      throw new SubmittedTransactionUnresolvedError(transaction.hash);
    }
    transactionJournal.update(
      journalOperationId,
      receipt.status === 1 ? 'confirmed' : 'reverted'
    );
    return receipt;
  } catch (error) {
    if (isTransactionReplacementError(error)) {
      const replacementHash = error.replacement.hash;
      if (error.cancelled) {
        transactionJournal.update(journalOperationId, 'cancelled', { replacementHash });
        throw new Error(`${action} transaction was cancelled: ${replacementHash}`);
      }
      if (error.reason === 'repriced' && error.receipt) {
        transactionJournal.update(
          journalOperationId,
          error.receipt.status === 1 ? 'confirmed' : 'reverted',
          { replacementHash }
        );
        return error.receipt;
      }
      transactionJournal.update(journalOperationId, 'replaced', {
        replacementHash,
        detail: `Transaction replacement reason: ${error.reason}`,
      });
      throw new SubmittedTransactionUnresolvedError(replacementHash);
    }
    if (isUnresolvedTransactionError(error)) throw error;
    transactionJournal.update(journalOperationId, 'unknown', {
      detail: error instanceof Error ? error.message : String(error),
    });
    throw new SubmittedTransactionUnresolvedError(transaction.hash);
  }
}

async function reconcileOpenUpgradeTransactions(
  signers: Signer[],
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<void> {
  const provider = signers[0]?.provider;
  if (!provider) throw new Error('No provider-backed signer is configured');
  const connectedNetwork = await provider.getNetwork();
  const openRecords = transactionJournal.listOpen(
    Number(connectedNetwork.chainId)
  );
  for (const record of openRecords) {
    const signer = await (async () => {
      for (const candidate of signers) {
        if (
          (await candidate.getAddress()).toLowerCase() ===
          record.signerAddress.toLowerCase()
        ) {
          return candidate;
        }
      }
      return undefined;
    })();
    if (!signer) {
      throw new ExistingUnresolvedTransactionError(record);
    }
    await reconcileJournalRecord(record, signer, transactionJournal);
  }
}

// 获取批处理大小
function getBatchSize(): number {
  // 从命令行参数获取
  if (args['batch-size'] && !isNaN(parseInt(args['batch-size']))) {
    const size = parseInt(args['batch-size']);
    if (size > 0 && size <= 500) {
      console.log(`使用命令行参数批处理大小: ${size}`);
      return size;
    }
    console.warn(`命令行参数批处理大小(${size})无效，必须在1-500范围内`);
  }
  
  // 从环境变量获取
  if (process.env.BATCH_SIZE && !isNaN(parseInt(process.env.BATCH_SIZE))) {
    const size = parseInt(process.env.BATCH_SIZE);
    if (size > 0 && size <= 500) {
      console.log(`使用环境变量批处理大小: ${size}`);
      return size;
    }
    console.warn(`环境变量批处理大小(${size})无效，必须在1-500范围内`);
  }
  
  // 默认值
  const defaultSize = 50;
  console.log(`使用默认批处理大小: ${defaultSize}`);
  return defaultSize;
}

// 是否为干运行模式
function isDryRunMode(): boolean {
  return args['dry-run'];
}

const ERC1967_IMPLEMENTATION_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

async function getNodeImplementation(
  nodeAddress: string,
  signer: Signer
): Promise<string> {
  if (!signer.provider) throw new Error('Signer has no provider');
  const stored = await signer.provider.getStorage(
    nodeAddress,
    ERC1967_IMPLEMENTATION_SLOT
  );
  return ethers.getAddress(`0x${stored.slice(-40)}`);
}

// 检查节点是否需要升级
async function checkNodeUpgradeNeeded(
  nodeAddress: string,
  implementationAddress: string,
  signer: Signer,
  logger: Logger,
  force: boolean = false
): Promise<boolean> {
  logger.info(`检查节点 ${nodeAddress} 是否需要升级`);
  
  // 强制模式下总是需要升级
  if (force) {
    logger.info('强制模式启用，将执行升级');
    return true;
  }
  
  const currentImpl = await getNodeImplementation(nodeAddress, signer);
  logger.info(`节点 ${nodeAddress} 当前实现: ${currentImpl}`);
  const needsUpgrade =
    currentImpl.toLowerCase() !== implementationAddress.toLowerCase();
  if (needsUpgrade) {
    logger.info(
      `节点 ${nodeAddress} 需要从 ${currentImpl} 升级到 ${implementationAddress}`
    );
    return true;
  }
  if (!signer.provider) throw new Error('Signer has no provider');
  const [step] = await planNodeInitializers(
    createInitializerStateReader(signer.provider),
    [{ node: nodeAddress, target: implementationAddress }]
  );
  if (initializerPending(step)) {
    logger.info(
      `节点 ${nodeAddress} 已使用目标实现，但 initializer 尚未执行，需要补执行: ${describeInitializerStep(step)}`
    );
    return true;
  }
  logger.info(`节点 ${nodeAddress} 已经使用目标实现`);
  return false;
}

function logInitializerPlan(logger: Logger, steps: readonly NodeInitializerStep[]): void {
  for (const step of steps) {
    logger.info(`initializer 计划: ${describeInitializerStep(step)}`);
  }
}

async function deployNewImplementation(
  signer: Signer,
  logger: Logger,
  contractName: string = args.implementation
): Promise<string> {
  const implementationName = deployableImplementation(contractName);
  await assertHardhatSignerWriteAllowed('Implementation deployment', signer);
  logger.info(`开始部署新的实现合约 ${implementationName}...`);
  
  if (isDryRunMode()) {
    logger.info('[干运行模式] 模拟部署实现合约，不执行实际交易');
    return '0x0000000000000000000000000000000000000000';
  }
  
  try {
    const SyncEngine = await ethers.getContractFactory(implementationName, signer);

    logger.info('发送部署交易...');
    const deploymentRequest = await SyncEngine.getDeployTransaction(
      ethers.ZeroAddress
    );
    const deploymentData = deploymentRequest.data;
    if (!deploymentData) {
      throw new Error('实现部署交易缺少字节码');
    }
    const deploymentReceipt = await submitEthersOnce(
      transactionOperationId('deploy-implementation', [
        ethers.keccak256(deploymentData),
      ]),
      'Implementation deployment',
      signer,
      () => signer.sendTransaction(deploymentRequest)
    );
    if (deploymentReceipt.status !== 1 || !deploymentReceipt.contractAddress) {
      throw new Error(`实现部署交易已回滚: ${deploymentReceipt.hash}`);
    }

    const syncEngineImplAddress = deploymentReceipt.contractAddress;
    logger.success(`新处理模块部署在: ${syncEngineImplAddress}`);

    // 验证合约兼容性
    logger.info('验证合约兼容性...');
    const identity = await createInitializerStateReader(ethers.provider)
      .implementationIdentity(syncEngineImplAddress);
    const requirement = implementationInitializer(identity);
    logger.success(
      `合约版本: ${identity.versionString}（reinitializerVersion() = ${
        identity.reinitializerVersion ?? '无'}，升级时执行 ${requirement.reinitializer ?? '无'}，` +
        `目标 initialized v${requirement.initializedVersion}）`
    );
    
    return syncEngineImplAddress;
  } catch (error) {
    if (isUnresolvedTransactionError(error)) throw error;
    logger.error('部署新实现失败', error);
    throw new Error(`部署新实现失败: ${error instanceof Error ? error.message : String(error)}`);
  }
}
/** Read Ownable owner and pick the matching Hardhat signer (no blind probing). */
async function resolveOwnerSignerForNode(
  nodeAddress: string,
  signers: Signer[],
  logger: Logger
): Promise<Signer | undefined> {
  const ownable = new ethers.Contract(
    nodeAddress,
    ['function owner() view returns (address)'],
    ethers.provider
  );
  const owner = (await ownable.owner()) as string;
  const ownerSigner = await selectOwnerSigner(owner, signers);
  if (!ownerSigner) {
    logger.error(
      `Hardhat 签名者中不存在节点 owner ${owner}（节点 ${nodeAddress}）；跳过 setMaxBatchSize`
    );
    return undefined;
  }
  logger.info(`节点 ${nodeAddress} owner=${owner}，将仅用该签名者设置批处理大小`);
  return ownerSigner;
}

// 设置批处理大小（调用方须已选定节点 Ownable owner 签名者）
async function setBatchSize(
  nodeAddress: string, 
  batchSize: number,
  signer: Signer, 
  logger: Logger
): Promise<boolean> {
  await assertHardhatSignerWriteAllowed('Batch-size configuration', signer);
  logger.info(`准备设置节点 ${nodeAddress} 的批处理大小为 ${batchSize}`);
  
  if (isDryRunMode()) {
    logger.info('[干运行模式] 模拟设置批处理大小，不执行实际交易');
    return true;
  }
  
  try {
    // 首先检查合约是否支持批处理大小设置
    const syncEngineInterface = new Interface([
      'function owner() view returns (address)',
      'function maxBatchSize() view returns (uint256)',
      'function setMaxBatchSize(uint256) returns ()',
      'function version() view returns (string)'
    ]);
    
    // 检查合约版本和接口支持
    const contract = new ethers.Contract(nodeAddress, syncEngineInterface, signer);
    const onChainOwner = (await contract.owner()) as string;
    const signerAddress = await signer.getAddress();
    if (onChainOwner.toLowerCase() !== signerAddress.toLowerCase()) {
      logger.error(
        batchSizeSignerMismatchMessage(
          nodeAddress as Address,
          onChainOwner as Address,
          signerAddress as Address
        )
      );
      return false;
    }
    try {
      const version = await contract.version();
      logger.info(`节点版本: ${version}`);
      
      // 检查是否支持批处理大小功能
      const code = await signer.provider?.getCode(nodeAddress);
      if (!code || code === '0x') {
        logger.error('节点地址没有部署合约');
        return false;
      }
      
      // 尝试调用 maxBatchSize 函数
      try {
        const currentBatchSize = await contract.maxBatchSize();
        logger.info(`当前批处理大小: ${currentBatchSize}`);
        
        if (currentBatchSize.toString() === batchSize.toString()) {
          logger.info(`批处理大小已经是 ${batchSize}，无需更改`);
          return true;
        }
      } catch (error) {
        if (error instanceof Error && 
            (error.message.includes('function selector was not recognized') || 
             error.message.includes('missing function'))) {
          logger.warn('此版本节点不支持批处理大小设置功能');
          return true; // 不支持此功能视为成功
        }
        throw error; // 其他错误继续抛出
      }
      
      // 设置新的批处理大小
      try {
        const receipt = await submitEthersOnce(
          transactionOperationId('set-batch-size', [
            nodeAddress,
            batchSize.toString(),
          ]),
          'Batch-size configuration',
          signer,
          () => contract.setMaxBatchSize(batchSize) as Promise<TransactionResponse>
        );
        if (receipt.status !== 1) {
          throw new Error(`设置批处理大小交易已回滚: ${receipt.hash}`);
        }
        
        // 验证设置结果
        const newBatchSize = await contract.maxBatchSize();
        if (newBatchSize.toString() === batchSize.toString()) {
          logger.success(`成功设置批处理大小为 ${batchSize}`);
          return true;
        } else {
          logger.error(`批处理大小验证失败，期望 ${batchSize}，实际 ${newBatchSize}`);
          return false;
        }
      } catch (error) {
        if (error instanceof Error && 
            (error.message.includes('function selector was not recognized') || 
             error.message.includes('missing function'))) {
          logger.warn('此版本节点不支持批处理大小设置功能');
          return true; // 不支持此功能视为成功
        }
        throw error;
      }
    } catch (error) {
      if (error instanceof Error && 
          (error.message.includes('function selector was not recognized') || 
           error.message.includes('missing function'))) {
        logger.warn('无法读取节点版本，可能是旧版本合约');
        return true; // 旧版本合约视为成功
      }
      throw error;
    }
  } catch (error) {
    if (isUnresolvedTransactionError(error)) throw error;
    logger.error('设置批处理大小过程中出现错误', error);
    return false;
  }
}

async function selectFactoryRoleSigner(
  factoryAddress: string,
  roleName: 'ADMIN_ROLE' | 'UPGRADER_ROLE',
  signers: Signer[]
): Promise<Signer> {
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const role = await factory[roleName]();
  for (const signer of signers) {
    if (await factory.hasRole(role, await signer.getAddress())) return signer;
  }
  throw new Error(`No Hardhat-configured signer has factory ${roleName}`);
}

async function assertFactoryUpgradeTarget(
  factoryAddress: string,
  nodes: string[],
  implementationAddress: string
): Promise<void> {
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const template = (await factory.implementationTemplate()) as string;
  for (const node of nodes) {
    const override = (await factory.proxyUpgradeTarget(node)) as string;
    const effectiveTarget =
      override === ethers.ZeroAddress ? template : override;
    if (
      effectiveTarget.toLowerCase() !== implementationAddress.toLowerCase()
    ) {
      throw new Error(
        `Factory target mismatch for ${node}: expected ${implementationAddress}, effective ${effectiveTarget}`
      );
    }
  }
  assertNoDowngrade(
    await planNodeUpgrades(
      createFactoryUpgradeStateReader(factoryAddress, ethers.provider),
      nodes
    ),
    { networkName: network.name, allowDowngrade: process.env.ALLOW_DOWNGRADE }
  );
}

/** Factory registry version = implementation generation (DataNode/EmptyLogic 1, V2 2, V3 3). */
async function registryVersionFor(implementation: string): Promise<bigint> {
  const identity = await createInitializerStateReader(ethers.provider).implementationIdentity(implementation);
  return implementationInitializer(identity).initializedVersion;
}

async function setFactoryImplementationTemplate(
  factoryAddress: string,
  implementationAddress: string,
  signer: Signer,
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<void> {
  const factory = await ethers.getContractAt(
    'SyncNodeFactory',
    factoryAddress,
    signer
  );
  const current = (await factory.implementationTemplate()) as string;
  if (current.toLowerCase() === implementationAddress.toLowerCase()) return;
  const registryVersion = await registryVersionFor(implementationAddress);
  const approval = (await factory.implementations(implementationAddress)) as {
    approved: boolean;
    version: bigint;
  };
  if (approval.approved && BigInt(approval.version) > registryVersion) {
    throw new Error(
      `Implementation ${implementationAddress} is approved as registry v${approval.version}, ` +
        `above its generation v${registryVersion}; the Factory only re-approves upward, revoke it first`
    );
  }
  if (!approval.approved || BigInt(approval.version) < registryVersion) {
    const approveReceipt = await submitEthersOnce(
      transactionOperationId('approve-implementation', [
        factoryAddress,
        implementationAddress,
      ]),
      'Factory implementation approval',
      signer,
      () =>
        factory.approveImplementation(
          implementationAddress,
          registryVersion
        ) as Promise<TransactionResponse>,
      transactionJournal
    );
    if (approveReceipt.status !== 1) {
      throw new Error(`Factory implementation approval reverted: ${approveReceipt.hash}`);
    }
  }
  const receipt = await submitEthersOnce(
    transactionOperationId('set-implementation-template', [
      factoryAddress,
      implementationAddress,
    ]),
    'Factory implementation-template update',
    signer,
    () =>
      factory.setImplementationTemplate(
        implementationAddress
      ) as Promise<TransactionResponse>,
    transactionJournal
  );
  if (receipt.status !== 1) {
    throw new Error(`Factory template update reverted: ${receipt.hash}`);
  }
}

interface FleetUpgradeResult {
  upgraded: string[];
  failed: string[];
}

// 通过工厂合约升级所有节点
async function upgradeAllWithFactory(
  signer: Signer,
  logger: Logger,
  contractsConfig: ContractsConfig,
  implementationAddress: string,
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<FleetUpgradeResult> {
  await assertHardhatSignerWriteAllowed('Factory fleet upgrade', signer);
  const initializerReader = createInitializerStateReader(ethers.provider);
  const planFor = (nodes: string[]): Promise<NodeInitializerStep[]> =>
    planNodeInitializers(
      initializerReader,
      nodes.map(node => ({ node, target: implementationAddress }))
    );
  if (isDryRunMode()) {
    logger.info('[干运行模式] 模拟工厂批量升级，不执行实际交易');
    if (implementationAddress !== ethers.ZeroAddress && contractsConfig.spenders.length > 0) {
      logInitializerPlan(logger, await planFor(contractsConfig.spenders));
    }
    return { upgraded: [...contractsConfig.spenders], failed: [] };
  }
  try {
    const factory = await ethers.getContractAt('SyncNodeFactory', contractsConfig.factory, signer);
    const allNodes = contractsConfig.spenders;
    
    if (allNodes.length === 0) {
      logger.warn('没有找到需要升级的节点');
      return { upgraded: [], failed: [] };
    }

    await assertFactoryUpgradeTarget(
      contractsConfig.factory,
      allNodes,
      implementationAddress
    );
    const plan = await planFor(allNodes);
    logInitializerPlan(logger, plan);
    const batchLimit = Number(await factory.batchUpgradeLimit());
    if (!Number.isSafeInteger(batchLimit) || batchLimit <= 0) {
      throw new Error(`Invalid factory batchUpgradeLimit: ${batchLimit}`);
    }
    logger.info(`开始批量升级 ${allNodes.length} 个节点...`);

    const upgraded: string[] = [];
    const failed: string[] = [];
    // batchUpgradeSpenders 对整批节点使用同一个 data，因此每批只放所需 initializer 相同的节点
    for (const [data, nodes] of groupByUpgradeData(plan)) {
      for (let index = 0; index < nodes.length; index += batchLimit) {
        const batch = nodes.slice(index, index + batchLimit);
        logger.info(
          `批次 ${batch.length} 个节点，data=${describeNodeReinitializerData(data) ?? data}`
        );
        const receipt = await submitEthersOnce(
          transactionOperationId('factory-batch-upgrade', [
            contractsConfig.factory,
            implementationAddress,
            ...(data === '0x' ? [] : [data]),
            ...batch,
          ]),
          'Factory fleet upgrade',
          signer,
          () =>
            factory.batchUpgradeSpenders(
              batch,
              data
            ) as Promise<TransactionResponse>,
          transactionJournal
        );
        if (receipt.status !== 1) {
          failed.push(...batch);
          continue;
        }
        for (const step of plan.filter(candidate => batch.includes(candidate.node))) {
          const [observed, initialized] = await Promise.all([
            getNodeImplementation(step.node, signer),
            initializerReader.initializedVersion(step.node),
          ]);
          if (
            observed.toLowerCase() === implementationAddress.toLowerCase() &&
            initialized >= step.requirement.initializedVersion
          ) {
            upgraded.push(step.node);
          } else {
            logger.warn(
              `节点 ${step.node} 未达到目标: 实现 ${observed}，initialized v${initialized}` +
                `（期望 ${implementationAddress}，≥ v${step.requirement.initializedVersion}）`
            );
            failed.push(step.node);
          }
        }
      }
    }
    logger.info(
      `工厂批量升级精确验证完成: 成功 ${upgraded.length}, 失败 ${failed.length}`
    );
    return { upgraded, failed };
  } catch (error) {
    if (isUnresolvedTransactionError(error)) throw error;
    logger.error('批量升级过程中发生错误', error);
    throw error;
  }
}

async function upgradeSingleNode(
  nodeAddress: string,
  signer: Signer,
  logger: Logger,
  contractsConfig: ContractsConfig,
  implementationAddress: string,
  transactionJournal: TransactionJournal = defaultTransactionJournal
): Promise<boolean> {
  await assertHardhatSignerWriteAllowed('Factory node upgrade', signer);
  if (isDryRunMode()) {
    logger.info('[干运行模式] 模拟工厂节点升级，不执行实际交易');
    if (implementationAddress !== ethers.ZeroAddress) {
      logInitializerPlan(
        logger,
        await planNodeInitializers(createInitializerStateReader(ethers.provider), [
          { node: nodeAddress, target: implementationAddress },
        ])
      );
    }
    return true;
  }
  try {
    const factory = await ethers.getContractAt('SyncNodeFactory', contractsConfig.factory, signer);
    await assertFactoryUpgradeTarget(
      contractsConfig.factory,
      [nodeAddress],
      implementationAddress
    );
    
    // 获取升级前的节点信息
    const beforeInfo = await getNodeInfo(nodeAddress, signer, logger);
    logger.info(`升级前节点信息:
      - 版本: ${beforeInfo.version}
      - 所有者: ${beforeInfo.owner}
      - 状态: ${beforeInfo.status}`);
    
    const initializerReader = createInitializerStateReader(ethers.provider);
    const [step] = await planNodeInitializers(initializerReader, [
      { node: nodeAddress, target: implementationAddress },
    ]);
    logInitializerPlan(logger, [step]);

    // 执行升级
    logger.info('执行节点升级...');
    const receipt = step.upgradeData === '0x'
      ? await submitEthersOnce(
        transactionOperationId('factory-node-upgrade', [
          contractsConfig.factory,
          nodeAddress,
        ]),
        'Factory node upgrade',
        signer,
        () => factory.upgradeSpender(nodeAddress) as Promise<TransactionResponse>,
        transactionJournal
      )
      : await submitEthersOnce(
        transactionOperationId('factory-node-upgrade-with-data', [
          contractsConfig.factory,
          nodeAddress,
          step.upgradeData,
        ]),
        'Factory node upgrade',
        signer,
        () =>
          factory.upgradeSpenderWithData(
            nodeAddress,
            step.upgradeData
          ) as Promise<TransactionResponse>,
        transactionJournal
      );
    
    if (receipt.status === 1) {
      logger.success('升级交易成功');
      
      // 等待一点时间确保区块链状态更新
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      const [observedImplementation, initialized] = await Promise.all([
        getNodeImplementation(nodeAddress, signer),
        initializerReader.initializedVersion(nodeAddress),
      ]);
      if (
        observedImplementation.toLowerCase() !==
        implementationAddress.toLowerCase()
      ) {
        logger.warn(
          `升级后实现不匹配: 当前 ${observedImplementation}，期望 ${implementationAddress}`
        );
        return false;
      }
      if (initialized < step.requirement.initializedVersion) {
        logger.warn(
          `升级后 initializer 未生效: initialized v${initialized}，期望 ≥ v${step.requirement.initializedVersion}`
        );
        return false;
      }
      logger.success(
        `升级成功，当前实现: ${observedImplementation}，initialized v${initialized}`
      );
      return true;
    } else {
      logger.error('升级交易失败');
      return false;
    }
  } catch (error) {
    if (isUnresolvedTransactionError(error)) throw error;
    logger.error('升级过程中发生错误', error);
    return false;
  }
}

// 单节点升级模式
async function singleNodeMode(logger: Logger) {
  try {
    // 获取节点地址
    let nodeAddress = args.node;
    if (!nodeAddress && process.env.NODE_ADDRESS) {
      nodeAddress = process.env.NODE_ADDRESS;
    }
    
    if (!nodeAddress) {
      logger.error('未指定节点地址，请使用 --node 参数或设置 NODE_ADDRESS 环境变量');
      process.exit(1);
    }
    
    logger.info(`准备升级节点: ${nodeAddress}`);
    
    // 获取批处理大小
    const batchSize = getBatchSize();
    logger.info(`批处理大小设置为: ${batchSize}`);
    
    // 加载部署数据以获取实现地址
    const deploymentsDir = path.join(__dirname, '../deployments');
    const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
    
    if (!fs.existsSync(deploymentFile)) {
      logger.error(`未找到网络 ${network.name} 的部署文件`);
      process.exit(1);
    }
    
    const deployData: Deployments = readDeploymentsFile(deploymentFile);
    
    // 部署新实现或使用已有实现
    let implementationAddress;
    if (args.deploy) {
      // 部署新实现
      logger.info('部署新的实现合约...');
      const [deployer] = await ethers.getSigners();
      implementationAddress = await deployNewImplementation(deployer, logger);
      
      // 更新部署数据
      if (!isDryRunMode()) {
        deployData.implementation = implementationAddress;
        deployData.upgradeTime = new Date().toISOString();
        fs.writeFileSync(deploymentFile, JSON.stringify(deployData, null, 2));
        logger.success('已更新部署数据中的实现地址');
      }
    } else {
      // 使用已有实现
      implementationAddress = deployData.implementation;
      if (!implementationAddress) {
        logger.error('部署数据中未找到实现地址，请先部署实现或使用 --deploy 参数');
        process.exit(1);
      }
    }
    
    logger.info(`目标实现地址: ${implementationAddress}`);
    
    const signers = await ethers.getSigners();
    if (signers.length === 0) {
      throw new Error('Hardhat 网络未配置可用签名者');
    }
    if (!deployData.spenderFactory) {
      throw new Error('部署数据中未找到工厂地址');
    }
    if (args.deploy && !isDryRunMode()) {
      const adminSigner = await selectFactoryRoleSigner(
        deployData.spenderFactory,
        'ADMIN_ROLE',
        signers
      );
      await setFactoryImplementationTemplate(
        deployData.spenderFactory,
        implementationAddress,
        adminSigner
      );
    }
    if (!isDryRunMode()) {
      await assertFactoryUpgradeTarget(
        deployData.spenderFactory,
        [nodeAddress],
        implementationAddress
      );
    }
    const upgradeSigner = await selectFactoryRoleSigner(
      deployData.spenderFactory,
      'UPGRADER_ROLE',
      signers
    );
    logger.info(
      `使用工厂升级签名者: ${await upgradeSigner.getAddress()}`
    );
    
    // 获取节点初始信息 - 使用第一个可用的签名者
    let initialInfo;
    let infoSigner: Signer | undefined;
    for (const signer of signers) {
      try {
        initialInfo = await getNodeInfo(nodeAddress, signer, logger);
        infoSigner = signer;
        break;
      } catch (error) {
        const msg = `使用签名者 ${signer.address} 获取节点信息失败`;
        logger.warn(`${msg}: ${error instanceof Error ? error.message : String(error)}，尝试下一个...`);
      }
    }
    
    if (!initialInfo) {
      logger.error('无法获取节点信息，所有签名者都失败');
      process.exit(1);
    }

    if (!infoSigner) {
      logger.error('无法确定用于查询节点信息的签名者');
      process.exit(1);
    }
    
    // 检查是否需要升级
    const needsUpgrade = await checkNodeUpgradeNeeded(
      nodeAddress, 
      implementationAddress, 
      infoSigner, 
      logger,
      args.force
    );
    
    if (!needsUpgrade && !args.force) {
      logger.info('节点已经使用最新实现，无需升级');
    } else {
      // 只通过工厂和已验证角色的签名者升级。
      logger.info('\n=== 开始升级节点 ===');
      const upgradeSuccess = await upgradeSingleNode(
        nodeAddress,
        upgradeSigner,
        logger,
        {
          factory: deployData.spenderFactory,
          spenders: [nodeAddress],
        },
        implementationAddress
      );
      
      if (upgradeSuccess) {
        logger.success(`节点 ${nodeAddress} 升级成功`);
      } else {
        logger.error(`节点 ${nodeAddress} 升级失败`);
        process.exit(1);
      }
    }
    
    // 设置批处理大小 — 仅节点 Ownable owner（禁止盲试全部账户）
    logger.info('\n=== 设置批处理大小 ===');
    const ownerSigner = await resolveOwnerSignerForNode(
      nodeAddress,
      signers,
      logger
    );
    const batchSizeSuccess = ownerSigner
      ? await setBatchSize(nodeAddress, batchSize, ownerSigner, logger)
      : false;

    if (batchSizeSuccess) {
      logger.success(`成功设置批处理大小为 ${batchSize}`);
    } else {
      logger.error('设置批处理大小失败');
    }
    
    // 获取最终节点状态
    logger.info('\n=== 最终节点状态 ===');
    
    for (const signer of signers) {
      try {
        await getNodeInfo(nodeAddress, signer, logger);
        break;
      } catch (error) {
        const msg = `使用签名者 ${signer.address} 获取节点状态失败`;
        logger.warn(`${msg}: ${error instanceof Error ? error.message : String(error)}，尝试下一个...`);
      }
    }
    
    logger.success('节点升级操作完成');
    
  } catch (error) {
    logger.error('单节点升级过程中出现错误', error);
    process.exit(1);
  }
}

// 批量升级模式
async function batchUpgradeMode(logger: Logger) {
  try {
    // 获取批处理大小
    const batchSize = getBatchSize();
    logger.info(`使用批处理大小: ${batchSize}`);
    
    // 获取当前环境
    const currentEnv = getActiveEnvironment();
    logger.info(`当前环境: ${currentEnv}`);
    
    // 加载部署数据
    const deploymentsDir = path.join(__dirname, '../deployments');
    const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
    
    if (!fs.existsSync(deploymentFile)) {
      logger.error(`未找到网络 ${network.name} 的部署文件`);
      throw new Error(`未找到网络 ${network.name} 的部署文件`);
    }
    
    const deployData: Deployments = readDeploymentsFile(deploymentFile);
    
    // 获取工厂地址
    if (!deployData.spenderFactory) {
      logger.error('部署数据中未找到工厂地址');
      throw new Error('部署数据中未找到工厂地址');
    }
    
    const factoryAddress = deployData.spenderFactory;
    logger.info(`使用工厂地址: ${factoryAddress}`);
    
    // 部署新实现或使用已有实现
    let implementationAddress;
    if (args.deploy) {
      // 部署新实现
      logger.info('部署新的实现合约...');
      const [deployer] = await ethers.getSigners();
      implementationAddress = await deployNewImplementation(deployer, logger);
      
      // 更新部署数据
      if (!isDryRunMode()) {
        deployData.implementation = implementationAddress;
        deployData.upgradeTime = new Date().toISOString();
        fs.writeFileSync(deploymentFile, JSON.stringify(deployData, null, 2));
        logger.success('已更新部署数据中的实现地址');
      }
    } else {
      // 使用已有实现
      implementationAddress = deployData.implementation;
      if (!implementationAddress) {
        logger.error('部署数据中未找到实现地址，请先部署实现或使用 --deploy 参数');
        throw new Error('部署数据中未找到实现地址');
      }
    }
    
    logger.info(`使用实现地址: ${implementationAddress}`);
    
    // 获取需要升级的节点列表
    const spenders = deployData.spenders || [];
    if (spenders.length === 0) {
      logger.error('部署数据中未找到任何节点');
      throw new Error('部署数据中未找到任何节点');
    }
    
    logger.info(`找到 ${spenders.length} 个节点需要处理`);
    
    const signers = await ethers.getSigners();
    if (signers.length === 0) {
      throw new Error('Hardhat 网络未配置可用签名者');
    }
    if (args.deploy && !isDryRunMode()) {
      const adminSigner = await selectFactoryRoleSigner(
        factoryAddress,
        'ADMIN_ROLE',
        signers
      );
      await setFactoryImplementationTemplate(
        factoryAddress,
        implementationAddress,
        adminSigner
      );
    }
    const upgradeSigner = await selectFactoryRoleSigner(
      factoryAddress,
      'UPGRADER_ROLE',
      signers
    );
    logger.info(`工厂升级签名者: ${await upgradeSigner.getAddress()}`);
    
    // 检查所有节点的当前状态
    logger.info('\n----- 预检阶段: 检查节点状态 -----');
    const nodesToUpgrade: string[] = [];
    
    for (const nodeAddress of spenders) {
      let needsUpgrade = false;
      
      // 用任意一个签名者检查状态
      for (const signer of signers) {
        try {
          needsUpgrade = await checkNodeUpgradeNeeded(
            nodeAddress, 
            implementationAddress, 
            signer,
            logger,
            args.force
          );
          
          if (needsUpgrade || args.force) {
            nodesToUpgrade.push(nodeAddress);
          }
          
          break;
        } catch (error) {
          logger.debug(`检查节点状态失败: ${error instanceof Error ? error.message : String(error)}`);
          continue;
        }
      }
    }
    
    // 如果强制模式，则所有节点都需要升级
    if (args.force && nodesToUpgrade.length < spenders.length) {
      logger.info('强制模式启用，将升级所有节点');
      nodesToUpgrade.length = 0; // 清空列表
      nodesToUpgrade.push(...spenders); // 添加所有节点
    }
    
    if (nodesToUpgrade.length === 0) {
      logger.success('所有节点已经是最新版本，无需升级');
      
      // 仍然检查批处理大小
      logger.info('\n----- 跳过升级，只检查批处理大小 -----');
    } else {
      logger.info('\n----- 第一阶段: 使用工厂合约批量升级 -----');
      logger.info(`有 ${nodesToUpgrade.length} 个节点需要升级`);

      const fleetResult = await upgradeAllWithFactory(
        upgradeSigner,
        logger,
        {
          factory: factoryAddress,
          spenders: nodesToUpgrade,
        },
        implementationAddress
      );

      if (fleetResult.failed.length > 0) {
        logger.info(
          `批量交易确认后有 ${fleetResult.failed.length} 个节点未达到目标实现，使用同一已授权签名者逐个重试`
        );
        const stillFailed: string[] = [];
        for (const nodeAddress of fleetResult.failed) {
          const success = await upgradeSingleNode(
            nodeAddress,
            upgradeSigner,
            logger,
            { factory: factoryAddress, spenders: [nodeAddress] },
            implementationAddress
          );
          if (!success) stillFailed.push(nodeAddress);
        }
        if (stillFailed.length > 0) {
          throw new Error(
            `Factory upgrade failed for nodes: ${stillFailed.join(', ')}`
          );
        }
      }
    }
    
    // 设置批处理大小 — 每节点仅用其 Ownable owner（禁止盲试全部账户）
    logger.info('\n----- 最终阶段: 设置批处理大小 -----');
    
    const batchSizeResults: {address: string, success: boolean}[] = [];
    
    for (const nodeAddress of spenders) {
      const ownerSigner = await resolveOwnerSignerForNode(
        nodeAddress,
        signers,
        logger
      );
      const success = ownerSigner
        ? await setBatchSize(nodeAddress, batchSize, ownerSigner, logger)
        : false;

      if (success) {
        logger.success(
          `使用 owner 签名者成功设置节点 ${nodeAddress} 的批处理大小为 ${batchSize}`
        );
      } else {
        logger.error(`节点 ${nodeAddress} 无法设置批处理大小（缺 owner 签名者或交易失败）`);
      }

      batchSizeResults.push({ address: nodeAddress, success });
    }
    
    // 统计批处理大小设置结果
    const successBatch = batchSizeResults.filter(r => r.success).length;
    const failedBatch = batchSizeResults.filter(r => !r.success).length;
    
    logger.info(`批处理大小设置结果 - 成功: ${successBatch}, 失败: ${failedBatch}`);
    
    // 整体结果统计
    logger.info('\n==== 批量升级整体结果 ====');
    logger.info(`总节点数: ${spenders.length}`);
    
    if (!isDryRunMode()) {
      // 更新部署数据
      deployData.lastUpgradeTime = new Date().toISOString();
      deployData.batchSize = batchSize;
      
      fs.writeFileSync(deploymentFile, JSON.stringify(deployData, null, 2));
      logger.success('部署信息已更新');
    } else {
      logger.info('[干运行模式] 跳过更新部署数据');
    }
    
    logger.success('批量升级操作完成');
    
  } catch (error) {
    logger.error('批量升级过程中发生错误', error);
    process.exit(1);
  }
}

// 主函数
async function main() {
  if (parsedArgs.key || process.env.NODE_KEY) {
    throw new Error(
      'Direct --key/NODE_KEY input is disabled; configure DEPLOYER_PRIVATE_KEY through Hardhat'
    );
  }
  await assertHardhatWriteAllowed('Node upgrade');

  if (network.name === 'sepolia' || network.name === 'mainnet') {
    console.warn(
      '[bootstrap-only] EOA yarn update uses Factory UPGRADER on the signer. ' +
        'After Timelock handoff/renounce, use yarn governance:encode-operation ' +
        '(set-template / upgrade-page --initializer) + Safe schedule → Timelock execute.'
    );
  }

  // 检查是否是干运行模式
  if (isDryRunMode()) {
    console.log('干运行模式: 将模拟所有操作而不执行实际交易');
  }
  
  // 调试日志
  console.log('环境变量:', {
    ALL: process.env.ALL,
    MULTI: process.env.MULTI,
    NODE_MULTI: process.env.NODE_MULTI,
    DEPLOY: process.env.DEPLOY
  });
  console.log('参数:', redactSensitiveValues(args));
  
  // 创建日志记录器
  let loggerName;
  if (args.all) {
    loggerName = 'all-nodes';
  } else if (args.node) {
    // 使用节点地址的简短形式作为日志标识
    loggerName = args.node.substring(0, 8);
  } else {
    loggerName = 'unknown';
  }
  
  const logger = new Logger(loggerName);
  logger.info(`开始升级操作 - 网络: ${network.name}`);
  
  // 获取当前环境
  const currentEnv = args.env || getActiveEnvironment();
  logger.info(`当前环境: ${currentEnv}`);
  const envInfo = getEnvironmentInfo();
  const envType = String(envInfo.environment) === 'production' ? '生产环境' 
    : String(envInfo.environment) === 'testnet' ? '测试网络' 
      : '开发环境';
  logger.info(`环境类型: ${envType}`);
  
  try {
    await reconcileOpenUpgradeTransactions(await ethers.getSigners());
    // 根据是否指定--all参数决定升级模式
    if (args.all) {
      logger.info('启动批量升级模式...');
      await batchUpgradeMode(logger);
    } else {
      logger.info('启动单节点升级模式...');
      await singleNodeMode(logger);
    }
  } catch (error) {
    logger.error('升级过程中出现错误', error);
    process.exit(1);
  }
}

// 执行主函数
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
// 导出函数供其他脚本使用
export {
  getNodeInfo,
  setBatchSize,
  checkNodeUpgradeNeeded,
  deployNewImplementation,
  upgradeAllWithFactory,
  upgradeSingleNode,
  assertFactoryUpgradeTarget,
  setFactoryImplementationTemplate
};
