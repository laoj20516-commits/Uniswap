// createNode.ts - 规范的数据节点部署工具
import { network, viem } from 'hardhat';
import { Address, isAddress, isHash } from 'viem';
import { contractsConfig, ContractType } from './contracts-config';
import fs from 'fs';
import path from 'path';
import minimist from 'minimist';
import { createHash, randomUUID } from 'crypto';
import { getAddressesByEnvironment, getActiveEnvironment, getEnvironmentInfo } from './address-config';
import dotenv from 'dotenv';
import { ethers } from 'ethers';
import { submitViemWrite } from './safety/hardhat-write-policy';
import {
  SerialTransactionExecutor,
  SubmittedTransactionUnresolvedError,
} from './safety/transaction-executor';
import {
  assertResumeContextMatches,
  parseNodeSession,
  SESSION_SCHEMA_VERSION,
} from './sessions/node-session';
import {
  batchSizeSignerMismatchMessage,
  selectOwnerWallet,
} from './utils/owner-wallet';
import {
  loadDeploymentEvidenceManifest,
  saveDeploymentManifest,
} from '../utils/deployments/index';
import type { SupportedChainId } from '../utils/deployments/index';
import {
  assertCreatedSpenderMatchesPrediction,
  predictNextSpenderAddress,
  type SpenderAddressPrediction,
} from './ops/spender-address-prediction';

// 加载环境变量
dotenv.config();

// 统一的错误处理类
interface ErrorDetails {
  [key: string]: unknown;
}

class NodeDeploymentError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly details?: ErrorDetails
  ) {
    super(message);
    this.name = 'NodeDeploymentError';
  }
}

// 统一的日志系统
const logger = {
  info: (message: string, ...args: unknown[]): void => {
    console.log(`[INFO] ${message}`, ...args);
  },
  error: (message: string, ...args: unknown[]): void => {
    console.error(`[ERROR] ${message}`, ...args);
  },
  warn: (message: string, ...args: unknown[]): void => {
    console.warn(`[WARN] ${message}`, ...args);
  },
  debug: (message: string, ...args: unknown[]): void => {
    if (process.env.DEBUG) {
      console.debug(`[DEBUG] ${message}`, ...args);
    }
  }
};

// 配置接口
interface DeployerConfig {
  batchSize?: number;
  concurrency?: number;
  force?: boolean;
  dryRun?: boolean;
  env?: string;
  file?: string;
  resume?: string;
  owner?: Address;
}

/** Minimal viem factory / processor helpers — typed via Hardhat getContractAt. */
async function getSyncNodeFactory(
  address: Address,
  client?: {
    public: Awaited<ReturnType<typeof viem.getPublicClient>>;
    wallet: Awaited<ReturnType<typeof viem.getWalletClients>>[number];
  }
) {
  if (client) {
    return viem.getContractAt('SyncNodeFactory', address, { client });
  }
  return viem.getContractAt('SyncNodeFactory', address);
}

async function getSyncEngine(
  address: Address,
  client?: {
    public: Awaited<ReturnType<typeof viem.getPublicClient>>;
    wallet: Awaited<ReturnType<typeof viem.getWalletClients>>[number];
  }
) {
  if (client) {
    return viem.getContractAt('SyncEngineV2', address, { client });
  }
  return viem.getContractAt('SyncEngineV2', address);
}

type FactoryContract = Awaited<ReturnType<typeof getSyncNodeFactory>>;
type ProcessorContract = Awaited<ReturnType<typeof getSyncEngine>>;

function optionalPositiveInteger(value: unknown, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new NodeDeploymentError(`${name} 必须是正整数`, 'INVALID_OPTION', {
      option: name,
      value
    });
  }
  return parsed;
}

function optionalBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value === '') return fallback;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  throw new NodeDeploymentError(
    '布尔环境变量必须是 true、false、1 或 0',
    'INVALID_OPTION',
    { value }
  );
}

// 配置验证函数
function validateConfig(config: DeployerConfig): void {
  if (config.batchSize && (config.batchSize < 1 || config.batchSize > 500)) {
    throw new NodeDeploymentError(
      '批处理大小必须在1-500之间',
      'INVALID_BATCH_SIZE',
      { batchSize: config.batchSize }
    );
  }

  if (config.concurrency && (config.concurrency < 1 || config.concurrency > 10)) {
    throw new NodeDeploymentError(
      '并发数必须在1-10之间',
      'INVALID_CONCURRENCY',
      { concurrency: config.concurrency }
    );
  }

  if (config.owner && !isAddress(config.owner)) {
    throw new NodeDeploymentError(
      '所有者地址格式无效',
      'INVALID_OWNER_ADDRESS',
      { owner: config.owner }
    );
  }
}

// 会话状态接口（schema 与 scripts/sessions/node-session.ts 对齐）
interface SessionState {
  schemaVersion: typeof SESSION_SCHEMA_VERSION;
  sessionId: string;
  startTime: string;
  operator: Address;
  factoryAddress: Address;
  batchSize: number;
  concurrency: number;
  environment: string;
  chainId: number;
  forceMode: boolean;
  totalAddresses: number;
  processedHashes: Record<string, boolean>;
  pendingAddresses: Address[];
  results: {
    success: DeploymentResult[];
    failed: DeploymentFailure[];
  };
  endTime?: string;
  duration?: string;
}

// 并发控制类
class ConcurrencyLimit {
  private running = 0;
  private readonly queue: Array<() => void> = [];
  private readonly maxRetries: number;
  private readonly retryDelay: number;

  constructor(
    private readonly concurrency: number,
    maxRetries = 3,
    retryDelay = 1000
  ) {
    this.maxRetries = maxRetries;
    this.retryDelay = retryDelay;
  }

  async add<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= this.concurrency) {
      await new Promise<void>(resolve => {
        this.queue.push(resolve);
      });
    }

    this.running++;
    
    try {
      return await this.executeWithRetry(fn);
    } finally {
      this.running--;
      
      if (this.queue.length > 0) {
        const next = this.queue.shift();
        if (next) next();
      }
    }
  }

  private async executeWithRetry<T>(fn: () => Promise<T>): Promise<T> {
    let lastError: Error | undefined;
    
    for (let i = 0; i < this.maxRetries; i++) {
      try {
        return await fn();
      } catch (error: unknown) {
        lastError = error instanceof Error ? error : new Error(String(error));
        logger.warn(`重试 ${i + 1}/${this.maxRetries}: ${lastError.message}`);
        await new Promise(resolve => setTimeout(resolve, this.retryDelay));
      }
    }
    
    throw lastError;
  }
}

// 缓存项接口
interface CacheItem {
  value: Address;
  timestamp: number;
}

// 缓存管理器
class CacheManager {
  private readonly cache: Map<string, CacheItem> = new Map();
  private readonly ttl: number;

  constructor(ttl = 5 * 60 * 1000) { // 默认5分钟
    this.ttl = ttl;
  }

  set(key: string, value: Address): void {
    this.cache.set(key, {
      value,
      timestamp: Date.now()
    });
  }

  get(key: string): Address | null {
    const item = this.cache.get(key);
    if (!item) return null;

    if (Date.now() - item.timestamp > this.ttl) {
      this.cache.delete(key);
      return null;
    }

    return item.value;
  }

  clear(): void {
    this.cache.clear();
  }
}

// 添加部署结果接口
interface DeploymentResult {
  address: Address;
  node: Address;
  hash: string;
  timestamp: string;
  txHash?: string;
  dryRun?: boolean;
  /** CREATE2 address the factory would deploy to (dry-run only). */
  predictedNode?: Address;
  forceMode?: boolean;
  batchSizeTxHash?: `0x${string}`;
  batchSizeError?: string;
}

// 添加部署失败结果接口
interface DeploymentFailure {
  address: Address;
  reason: string;
  hash: string;
  timestamp: string;
  transactionHash?: string;
  transactionPhase?: 'create-node' | 'set-batch-size';
  node?: Address;
  replacementReason?: 'repriced' | 'replaced' | 'cancelled';
}

interface SubmittedNodeTransaction {
  hash: `0x${string}`;
  phase: 'create-node' | 'set-batch-size';
  node?: Address;
  replacementReason?: 'repriced' | 'replaced' | 'cancelled';
}

type SubmissionRecorder = (
  transaction: SubmittedNodeTransaction
) => void | Promise<void>;

// 环境信息接口
interface EnvironmentInfo {
  name: string;
  networkType: string;
  environment: string;
  chainId: number;
  rpcUrl: string;
  blockExplorer: string;
  addresses: Address[];
  contracts: {
    factoryAddress: string;
    syncImplAddress: string;
    permit2Address: string;
  };
}

// 定义节点信息接口
interface NodeInfo {
  address: Address;
  owner: Address | '未知';
  batchSize: bigint | '未知';
  implementation: string;
  error?: string;
}

// 获取实现合约地址
async function getImplementationAddress(proxyAddress: Address): Promise<string> {
  try {
    // 使用 ERC1967 存储槽获取实现地址
    const implementationSlot = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
    const publicClient = await viem.getPublicClient();
    const implementation = await publicClient.getStorageAt({
      address: proxyAddress,
      slot: implementationSlot as `0x${string}`
    });
    return implementation || '未知';
  } catch (error) {
    console.error(`获取实现合约地址失败: ${error}`);
    return '未知';
  }
}

// 显示帮助信息
function showHelp(): void {
  console.log(`
数据节点部署工具 - 支持单节点和批量部署

用法: 
  # 设置环境变量运行（推荐）
  MULTI=true npx hardhat run scripts/createNode.ts --network <网络名>
  
  # 或使用命令行参数
  npx hardhat run scripts/createNode.ts --network <网络名> --multi

环境变量:
  NODE_OWNER               指定节点所有者地址 (单节点模式)
  NODE_OWNERS              逗号分隔的地址列表 (批量模式)
  MULTI 或 NODE_MULTI      设置为true启用批量部署模式
  NODE_FILE                从文件加载地址列表 (每行一个地址)
  BATCH_SIZE               设置节点批处理大小 (默认: 20)
  CONCURRENCY              设置默认并发数 (默认: 3)
  RESUME_SESSION           继续之前的部署会话（须 schema v1，且 chain/operator/factory/batch/force 一致）
  DRY_RUN                  设置为true启用模拟运行
  FORCE                    设置为true启用强制模式
  LIST_ONLY                设置为true只列出现有节点
  NODE_ENV                 设置默认环境 (development, testnet, mainnet)
  VERIFY_AFTER_DEPLOY      设置为false跳过部署后验证

会话管理:
  yarn sessions:list
  yarn sessions:clean -- --force --legacy --completed
  说明见 docs/runbooks/local-node-sessions.md

示例:
  # 创建单个节点
  npx hardhat run scripts/createNode.ts --network localhost
  
  # 指定所有者创建节点
  NODE_OWNER=0x123... npx hardhat run scripts/createNode.ts --network localhost
  
  # 批量部署模式
  MULTI=true npx hardhat run scripts/createNode.ts --network localhost
  
  # 从文件加载地址批量部署
  MULTI=true NODE_FILE=addresses.txt npx hardhat run scripts/createNode.ts --network localhost
  
  # 继续之前的批量部署会话（仅对当前仍存活的同一条链）
  MULTI=true RESUME_SESSION=session-2026-09-10T07-54-24-185Z-1a1256ce \\
    npx hardhat run scripts/createNode.ts --network localhost
  
  # 在特定环境部署
  PUBLIC_NETWORK_CONFIRM=sepolia NODE_ENV=testnet MULTI=true npx hardhat run scripts/createNode.ts --network sepolia
  `);
}

// 显示环境信息
async function showEnvironmentInfo(): Promise<void> {
  const envInfo = getEnvironmentInfo() as EnvironmentInfo;
  logger.info('\n🌍 环境信息:');
  logger.info(`   网络类型: ${envInfo.networkType}`);
  logger.info(`   链ID: ${envInfo.chainId}`);
  logger.info(`   RPC URL: ${envInfo.rpcUrl}`);
  logger.info(`   区块浏览器: ${envInfo.blockExplorer}`);
}

// 验证合约
async function verifyContract(address: Address, constructorArguments: unknown[] = []): Promise<void> {
  try {
    logger.info(`🔍 验证合约: ${address}`);
    // 使用 hardhat 的 verify 任务
    const { run } = require('hardhat');
    await run('verify:verify', {
      address,
      constructorArguments
    });
    logger.info(`✅ 合约验证成功: ${address}`);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.warn(`⚠️ 合约验证失败: ${errorMessage}`);
  }
}

// 更新部署数据
async function updateDeploymentData(newAddresses: Address[]): Promise<void> {
  try {
    const deployData = await contractsConfig.getDeploymentData();
    if (deployData) {
      if (!deployData.spenders) {
        deployData.spenders = [...newAddresses];
      } else {
        for (const addr of newAddresses) {
          if (!deployData.spenders.includes(addr)) {
            deployData.spenders.push(addr);
          }
        }
      }

      await contractsConfig.updateSpenders(deployData.spenders);
      logger.info(`✅ 部署数据已更新，共 ${deployData.spenders.length} 个数据节点`);

      // Keep v3 ops manifest node inventory in sync (ops: node_inventory).
      const publicClient = await viem.getPublicClient();
      const chainId = Number(
        deployData.chainId ?? (await publicClient.getChainId())
      );
      if (chainId === 1 || chainId === 11155111 || chainId === 31337) {
        try {
          const manifest = loadDeploymentEvidenceManifest(
            chainId as SupportedChainId
          );
          const existing = new Set(
            manifest.nodes.map((n) => n.toLowerCase())
          );
          for (const addr of deployData.spenders) {
            if (!existing.has(addr.toLowerCase())) {
              manifest.nodes.push(addr);
              existing.add(addr.toLowerCase());
            }
          }
          saveDeploymentManifest(manifest);
          logger.info(
            `✅ v3 manifest nodes 已同步 (${manifest.nodes.length})`
          );
        } catch (manifestError: unknown) {
          const msg =
            manifestError instanceof Error
              ? manifestError.message
              : String(manifestError);
          logger.warn(`⚠️ 无法同步 v3 manifest nodes: ${msg}`);
        }
      }
    }
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.warn(`⚠️ 无法更新部署数据: ${errorMessage}`);
  }
}

// 节点部署器类
class NodeDeployer {
  private readonly cache: CacheManager;
  private readonly concurrencyLimit: ConcurrencyLimit;
  private readonly writeExecutor: SerialTransactionExecutor;
  private readonly sessionDir: string;
  private readonly sessionFile: string;

  constructor(
    private readonly config: DeployerConfig
  ) {
    this.cache = new CacheManager();
    this.concurrencyLimit = new ConcurrencyLimit(config.concurrency || 3);
    this.writeExecutor = new SerialTransactionExecutor();
    this.sessionDir = path.join(__dirname, '../results/sessions');
    this.sessionFile = path.join(this.sessionDir, `${config.resume || this.generateSessionId()}.json`);
  }

  // 生成会话ID
  private generateSessionId(): string {
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    return `session-${timestamp}-${randomUUID().slice(0, 8)}`;
  }

  // 保存会话状态
  private saveSessionState(state: SessionState): void {
    if (!fs.existsSync(this.sessionDir)) {
      fs.mkdirSync(this.sessionDir, { recursive: true });
    }
    const temporaryPath = `${this.sessionFile}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temporaryPath, JSON.stringify(state, null, 2), {
      encoding: 'utf8',
      flag: 'wx',
    });
    fs.renameSync(temporaryPath, this.sessionFile);
  }

  // 加载会话状态
  private loadSessionState(): SessionState | null {
    if (!fs.existsSync(this.sessionFile)) {
      return null;
    }
    const data = JSON.parse(fs.readFileSync(this.sessionFile, 'utf8')) as unknown;
    parseNodeSession(data);
    return data as SessionState;
  }

  // 生成地址哈希
  private getAddressHash(address: string): string {
    return createHash('md5').update(address.toLowerCase()).digest('hex').slice(0, 8);
  }

  // 从文件加载地址列表
  private loadAddressesFromFile(filePath: string): Address[] {
    try {
      // 使用绝对路径
      const absolutePath = path.resolve(__dirname, '..', filePath);
      const fileContent = fs.readFileSync(absolutePath, 'utf8');
      const addresses = fileContent
        .split('\n')
        .map(line => line.trim())
        .filter(line => line && line.startsWith('0x') && line.length === 42) as Address[];
      
      logger.info(`从文件加载了 ${addresses.length} 个地址`);
      return addresses;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new NodeDeploymentError(
        `无法从文件加载地址: ${errorMessage}`,
        'FILE_LOAD_ERROR',
        { filePath, error }
      );
    }
  }

  // 格式化时间差
  private formatDuration(ms: number): string {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}分${remainingSeconds}秒`;
  }

  // 批量部署节点
  // 初始化并获取会话状态
  private async initializeSession(): Promise<{
    sessionState: SessionState;
    addresses: Address[];
    factory: FactoryContract;
    operator: Address;
    factoryAddress: Address;
  }> {
    logger.info(`🚀 启动批量部署节点 (会话ID: ${path.basename(this.sessionFile, '.json')})`);
    logger.info(`📊 配置: 并发数=${this.config.concurrency}, 批处理大小=${this.config.batchSize}`);

    // 获取操作员地址
    const [walletClient] = await viem.getWalletClients();
    const operator = walletClient.account.address;
    const publicClient = await viem.getPublicClient();
    const chainId = await publicClient.getChainId();
    logger.info(`👤 操作员: ${operator}`);

    // 获取工厂合约
    const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
    const factory = await getSyncNodeFactory(factoryAddress);

    // 加载地址列表
    const addresses = await this.loadAddresses();

    // 获取或创建会话状态
    let sessionState = this.loadSessionState();
    if (sessionState) {
      assertResumeContextMatches(sessionState, {
        chainId,
        operator,
        factoryAddress,
        batchSize: this.config.batchSize || 20,
        forceMode: Boolean(this.config.force),
      });
      logger.info('📋 继续之前的部署会话');
      logger.info(
        '   之前结果: 成功=' + sessionState.results.success.length + ', ' +
        '失败=' + sessionState.results.failed.length + ', ' +
        '待处理=' + sessionState.pendingAddresses.length
      );
      return { sessionState, addresses: sessionState.pendingAddresses, factory, operator, factoryAddress };
    } 

    // 创建新的会话状态
    sessionState = {
      schemaVersion: SESSION_SCHEMA_VERSION,
      sessionId: path.basename(this.sessionFile, '.json'),
      startTime: new Date().toISOString(),
      operator,
      factoryAddress,
      batchSize: this.config.batchSize || 20,
      concurrency: this.config.concurrency || 3,
      environment: this.config.env || 'development',
      chainId,
      forceMode: Boolean(this.config.force),
      totalAddresses: addresses.length,
      processedHashes: {},
      pendingAddresses: addresses,
      results: { success: [], failed: [] }
    };
    
    return { sessionState, addresses, factory, operator, factoryAddress };
  }

  // 加载地址列表
  private async loadAddresses(): Promise<Address[]> {
    if (this.config.owner) {
      logger.info(`👤 使用指定节点所有者: ${this.config.owner}`);
      return [this.config.owner];
    }
    
    if (process.env.NODE_OWNERS) {
      const addresses = process.env.NODE_OWNERS.split(',').map(addr => addr.trim()) as Address[];
      const invalidAddresses = addresses.filter(address => !isAddress(address));
      if (invalidAddresses.length > 0) {
        throw new NodeDeploymentError(
          'NODE_OWNERS 包含无效地址',
          'INVALID_OWNER_ADDRESS',
          { invalidAddresses }
        );
      }
      logger.info(`📋 从环境变量NODE_OWNERS加载${addresses.length}个地址`);
      return addresses;
    }

    if (this.config.file) {
      logger.info(`📄 从文件加载地址: ${this.config.file}`);
      return this.loadAddressesFromFile(this.config.file);
    }
    
    const activeEnv = getActiveEnvironment();
    const addresses = getAddressesByEnvironment(activeEnv);
    logger.info(`📋 使用${activeEnv}环境的默认地址列表 (共${addresses.length}个地址)`);
    return addresses;
  }

  // 处理单个地址
  private async processAddress(address: Address, factory: FactoryContract, sessionState: SessionState): Promise<void> {
    const addressHash = this.getAddressHash(address);

    // 检查是否已处理
    if (sessionState.processedHashes[addressHash]) {
      logger.info(`⏭️ 跳过已处理地址: ${address} (${addressHash})`);
      return;
    }

    const unresolvedFailure = [...sessionState.results.failed]
      .reverse()
      .find(failure =>
        failure.address.toLowerCase() === address.toLowerCase() &&
        failure.transactionHash
      );
    if (
      unresolvedFailure?.transactionHash &&
      isHash(unresolvedFailure.transactionHash)
    ) {
      try {
        const publicClient = await viem.getPublicClient();
        const receipt = await publicClient.getTransactionReceipt({
          hash: unresolvedFailure.transactionHash,
        });
        logger.info(
          `恢复交易 ${receipt.transactionHash} 状态: ${receipt.status}`
        );
        if (
          receipt.status === 'success' &&
          unresolvedFailure.transactionPhase === 'create-node'
        ) {
          if (
            unresolvedFailure.replacementReason === 'cancelled' ||
            unresolvedFailure.replacementReason === 'replaced'
          ) {
            throw new Error(
              `Creation transaction was ${unresolvedFailure.replacementReason}; explicit operator review is required`
            );
          }
          const recoveredNode = this.createdNodeFromReceipt(address, receipt);
          await this.verifyCreatedNode(factory, address, recoveredNode);
          await contractsConfig.addSpender(recoveredNode);
          const walletClients = await viem.getWalletClients();
          const ownerWallet = selectOwnerWallet(address, walletClients);
          let batchSizeError: string | undefined;
          if (ownerWallet) {
            try {
              await this.configureBatchSize(
                recoveredNode,
                publicClient,
                ownerWallet,
                transaction => {
                  unresolvedFailure.transactionHash = transaction.hash;
                  unresolvedFailure.transactionPhase = transaction.phase;
                  unresolvedFailure.node = transaction.node;
                  unresolvedFailure.replacementReason =
                    transaction.replacementReason;
                  unresolvedFailure.reason =
                    `Submitted ${transaction.phase} transaction is awaiting confirmation`;
                  unresolvedFailure.timestamp = new Date().toISOString();
                  this.saveSessionState(sessionState);
                }
              );
            } catch (error: unknown) {
              if (error instanceof SubmittedTransactionUnresolvedError) {
                throw error;
              }
              batchSizeError =
                error instanceof Error ? error.message : String(error);
              logger.warn(
                `已恢复创建的节点 ${recoveredNode}，但批处理大小配置失败: ${batchSizeError}`
              );
            }
          } else {
            logger.warn(
              `已恢复节点 ${recoveredNode}；所有者 ${address} 不在本地签名者中，跳过批处理大小配置`
            );
          }
          sessionState.results.success.push({
            address,
            node: recoveredNode,
            hash: addressHash,
            timestamp: new Date().toISOString(),
            forceMode: this.config.force,
            ...(batchSizeError ? { batchSizeError } : {}),
          });
          sessionState.results.failed = sessionState.results.failed.filter(
            failure => failure.address.toLowerCase() !== address.toLowerCase()
          );
          sessionState.processedHashes[addressHash] = true;
          sessionState.pendingAddresses =
            sessionState.pendingAddresses.filter(item => item !== address);
          this.saveSessionState(sessionState);
          return;
        }
        if (
          receipt.status === 'success' &&
          unresolvedFailure.transactionPhase === 'set-batch-size' &&
          unresolvedFailure.node
        ) {
          if (
            unresolvedFailure.replacementReason === 'cancelled' ||
            unresolvedFailure.replacementReason === 'replaced'
          ) {
            throw new Error(
              `Batch-size transaction was ${unresolvedFailure.replacementReason}; explicit operator review is required`
            );
          }
          const processor = await getSyncEngine(unresolvedFailure.node);
          const observedBatchSize =
            (await processor.read.maxBatchSize()) as bigint;
          if (observedBatchSize !== BigInt(this.config.batchSize || 20)) {
            throw new Error(
              `Recovered batch size ${observedBatchSize} does not match requested value`
            );
          }
          sessionState.results.success.push({
            address,
            node: unresolvedFailure.node,
            hash: addressHash,
            timestamp: new Date().toISOString(),
            forceMode: this.config.force,
          });
          sessionState.results.failed = sessionState.results.failed.filter(
            failure => failure !== unresolvedFailure
          );
          sessionState.processedHashes[addressHash] = true;
          sessionState.pendingAddresses =
            sessionState.pendingAddresses.filter(item => item !== address);
          this.saveSessionState(sessionState);
          return;
        }
        if (
          receipt.status === 'success' &&
          this.config.force &&
          !unresolvedFailure.transactionPhase
        ) {
          throw new Error(
            'Legacy force-mode session lacks receipt phase metadata; refusing automatic resubmission'
          );
        }
        if (receipt.status === 'reverted') {
          unresolvedFailure.reason =
            `Transaction ${receipt.transactionHash} reverted; explicit operator retry is required`;
          unresolvedFailure.timestamp = new Date().toISOString();
          logger.warn(unresolvedFailure.reason);
          this.saveSessionState(sessionState);
          return;
        }
        sessionState.results.failed = sessionState.results.failed.filter(
          failure => failure !== unresolvedFailure
        );
      } catch {
        logger.warn(
          `交易 ${unresolvedFailure.transactionHash} 仍未确认，保持待处理且不重复提交`
        );
        this.saveSessionState(sessionState);
        return;
      }
    }

    logger.info(`🔄 开始处理用户地址: ${address} (${addressHash})`);

    try {
      await this.deployNodeForAddress(address, addressHash, factory, sessionState);
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (error instanceof SubmittedTransactionUnresolvedError) {
        const unresolvedHash = String(error.transactionHash);
        const existing = sessionState.results.failed.find(
          failure =>
            failure.address.toLowerCase() === address.toLowerCase() &&
            failure.transactionHash === unresolvedHash
        );
        if (existing) {
          existing.reason = errorMessage;
          existing.timestamp = new Date().toISOString();
        } else {
          sessionState.results.failed.push({
            address,
            reason: errorMessage,
            hash: addressHash,
            timestamp: new Date().toISOString(),
            transactionHash: unresolvedHash,
          });
        }
        logger.warn(
          `交易状态未知，保留 ${address} 在待处理列表中以便恢复；哈希: ${String(error.transactionHash)}`
        );
        this.saveSessionState(sessionState);
        return;
      }
      sessionState.results.failed.push({
        address,
        reason: errorMessage,
        hash: addressHash,
        timestamp: new Date().toISOString(),
      });
      this.saveSessionState(sessionState);
      return;
    }

    // 更新会话状态
    sessionState.processedHashes[addressHash] = true;
    sessionState.pendingAddresses = sessionState.pendingAddresses.filter(addr => addr !== address);
    this.saveSessionState(sessionState);
  }

  // 为地址部署节点
  private async deployNodeForAddress(
    address: Address,
    addressHash: string,
    factory: FactoryContract,
    sessionState: SessionState
  ): Promise<void> {
    // 检查是否已有节点
    const existingNode = await factory.read.userToSpender([address]) as Address;
    if (existingNode && existingNode !== ethers.ZeroAddress) {
      if (!this.config.force) {
        logger.info(`用户 ${address} 已有数据节点: ${existingNode}`);
        const result: DeploymentResult = {
          address,
          node: existingNode,
          hash: addressHash,
          timestamp: new Date().toISOString(),
          forceMode: false
        };
        sessionState.results.success.push(result);
        return;
      }
      logger.warn(`强制模式: 为用户 ${address} 创建新节点`);
    }

    // 如果是干运行模式，模拟成功
    if (this.config.dryRun) {
      const prediction = await this.predictNodeAddress(
        factory,
        address,
        await viem.getPublicClient()
      );
      const result: DeploymentResult = {
        address,
        node: '0x0000000000000000000000000000000000000000',
        hash: addressHash,
        timestamp: new Date().toISOString(),
        dryRun: true,
        ...(prediction.supported && { predictedNode: prediction.address as Address }),
      };
      sessionState.results.success.push(result);
      return;
    }
    
    const recordSubmitted: SubmissionRecorder = transaction => {
      sessionState.results.failed = sessionState.results.failed.filter(
        failure => failure.address.toLowerCase() !== address.toLowerCase()
      );
      sessionState.results.failed.push({
        address,
        reason: `Submitted ${transaction.phase} transaction is awaiting confirmation`,
        hash: addressHash,
        timestamp: new Date().toISOString(),
        transactionHash: transaction.hash,
        transactionPhase: transaction.phase,
        node: transaction.node,
        replacementReason: transaction.replacementReason,
      });
      this.saveSessionState(sessionState);
    };

    // 部署节点
    const { node: nodeAddress, batchSizeError } = await this.deployNode(
      address,
      recordSubmitted
    );
    sessionState.results.failed = sessionState.results.failed.filter(
      failure => failure.address.toLowerCase() !== address.toLowerCase()
    );
    const result: DeploymentResult = {
      address,
      node: nodeAddress,
      hash: addressHash,
      timestamp: new Date().toISOString(),
      ...(batchSizeError ? { batchSizeError } : {}),
    };
    sessionState.results.success.push(result);
  }

  // 显示部署结果
  private displayResults(sessionState: SessionState): void {
    if (sessionState.results.success.length > 0) {
      logger.info('\n成功创建的数据节点:');
      for (const item of sessionState.results.success) {
        if (item.dryRun) {
          logger.info(`用户: ${item.address} -> 节点: [演练模式]`);
        } else {
          logger.info(`用户: ${item.address} -> 节点: ${item.node}`);
        }
      }
    }

    if (sessionState.results.failed.length > 0) {
      logger.info('\n失败的地址:');
      for (const item of sessionState.results.failed) {
        logger.info(`用户: ${item.address} - 失败原因: ${item.reason}`);
      }
    }

    if (sessionState.pendingAddresses.length > 0) {
      logger.info(`\n⚠️ 还有 ${sessionState.pendingAddresses.length} 个地址未处理`);
      logger.info(
        '要继续部署，请运行: npx hardhat run scripts/createNode.ts ' +
        `--multi --resume ${sessionState.sessionId} --network <网络名>`
      );
    } else {
      logger.info('\n✅ 所有地址处理完成！');
    }
  }

  async deployMultipleNodes(): Promise<void> {
    try {
      // 初始化会话
      const { sessionState, addresses, factory } = await this.initializeSession();
      
      // 保存初始状态
      this.saveSessionState(sessionState);

      // 创建部署任务
      const tasks = addresses.map(address => 
        this.concurrencyLimit.add(async () => 
          this.processAddress(address, factory, sessionState)
        )
      );

      // 执行所有任务
      logger.info(`⏱️ 开始并发处理 (并发数: ${this.config.concurrency})...`);
      const startTime = Date.now();
      await Promise.all(tasks);
      const endTime = Date.now();
      const duration = this.formatDuration(endTime - startTime);

      // 更新会话状态
      if (sessionState.pendingAddresses.length === 0) {
        sessionState.endTime = new Date().toISOString();
        sessionState.duration = duration;
      }
      this.saveSessionState(sessionState);

      // 输出结果汇总
      logger.info(`\n==== 部署结果汇总 (耗时: ${duration}) ====`);
      logger.info(`✅ 成功: ${sessionState.results.success.length}, ❌ 失败: ${sessionState.results.failed.length}`);

      // 更新部署数据
      if (!this.config.dryRun && sessionState.results.success.length > 0) {
        const newNodes = sessionState.results.success
          .filter(item => !item.dryRun)
          .map(item => item.node);
        await updateDeploymentData(newNodes);
      }

      // 显示结果详情
      this.displayResults(sessionState);

    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      throw new NodeDeploymentError(
        `批量部署过程中发生错误: ${errorMessage}`,
        'BATCH_DEPLOYMENT_FAILED',
        { error }
      );
    }
  }

  // 检查缓存中的节点
  private checkCachedNode(owner: Address): Address | null {
    const cacheKey = `node_${owner.toLowerCase()}`;
    const cachedNode = this.cache.get(cacheKey);
    if (cachedNode) {
      logger.info(`使用缓存的节点地址: ${cachedNode}`);
      return cachedNode;
    }
    return null;
  }

  // 检查现有节点
  private async checkExistingNode(factory: FactoryContract, owner: Address): Promise<Address | null> {
    const existingNode = await factory.read.userToSpender([owner]) as Address;
    const cacheKey = `node_${owner.toLowerCase()}`;
    
    if (existingNode && existingNode !== ethers.ZeroAddress) {
      if (!this.config.force) {
        logger.info(`用户 ${owner} 已有数据节点: ${existingNode}`);
        this.cache.set(cacheKey, existingNode);
        return existingNode;
      }
      logger.warn(`强制模式: 为用户 ${owner} 创建新节点`);
    }
    return null;
  }

  private createdNodeFromReceipt(
    owner: Address,
    receipt: { logs: readonly { topics: readonly string[]; data: string }[] }
  ): Address {
    const eventInterface = new ethers.Interface([
      'event SpenderCreated(address indexed owner, address indexed spender)',
    ]);
    for (const log of receipt.logs) {
      try {
        const parsed = eventInterface.parseLog({
          topics: [...log.topics],
          data: log.data,
        });
        if (
          parsed?.name === 'SpenderCreated' &&
          String(parsed.args.owner).toLowerCase() === owner.toLowerCase()
        ) {
          return String(parsed.args.spender) as Address;
        }
      } catch {
        // Ignore unrelated logs.
      }
    }
    throw new Error(`SpenderCreated event for ${owner} was not found`);
  }

  private async verifyCreatedNode(
    factory: FactoryContract,
    owner: Address,
    node: Address
  ): Promise<void> {
    const [registered, observedOwner] = await Promise.all([
      factory.read.isRegistered([node]) as Promise<boolean>,
      factory.read.proxyToOps([node]) as Promise<Address>,
    ]);
    if (!registered || observedOwner.toLowerCase() !== owner.toLowerCase()) {
      throw new Error(
        `Created node verification failed for ${node} and owner ${owner}`
      );
    }
  }

  // 创建前给出 CREATE2 预测地址；旧版 CREATE 工厂不支持时只告警
  private async predictNodeAddress(
    factory: FactoryContract,
    owner: Address,
    publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>
  ): Promise<SpenderAddressPrediction> {
    const prediction = await predictNextSpenderAddress({
      factory: factory.address,
      getCode: address => publicClient.getCode({ address: address as Address }),
      predict: async () => (await factory.read.predictSpenderAddress([owner])) as Address,
    });
    if (prediction.supported) {
      logger.info(`用户 ${owner} 的新节点预测地址 (CREATE2): ${prediction.address}`);
    } else {
      logger.warn(`⚠️ ${prediction.reason}`);
    }
    return prediction;
  }

  // 创建新节点
  private async createNewNode(
    factory: FactoryContract,
    owner: Address,
    publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>,
    walletClient: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
    onSubmitted?: SubmissionRecorder
  ): Promise<Address> {
    // 检查是否有 ADMIN_ROLE 权限
    const ADMIN_ROLE = (await factory.read.ADMIN_ROLE()) as `0x${string}`;
    const hasAdminRole = (await factory.read.hasRole([
      ADMIN_ROLE,
      walletClient.account.address,
    ])) as boolean;
    if (!hasAdminRole) {
      throw new Error('当前账户没有 ADMIN_ROLE 权限');
    }

    // 参数验证
    if (owner === ethers.ZeroAddress) {
      throw new Error('Owner 不能是零地址');
    }

    // 检查是否已有节点
    const existingNode = (await factory.read.userToSpender([
      owner,
    ])) as Address;
    if (existingNode !== ethers.ZeroAddress && !this.config.force) {
      throw new Error('用户已有节点');
    }

    const prediction = await this.predictNodeAddress(factory, owner, publicClient);

    // 使用工厂合约的 createSpender 方法创建节点
    const { receipt } = await submitViemWrite({
      action: 'Node creation',
      publicClient,
      walletClient,
      submit: account => factory.write.createSpender([owner], { account }),
      waitForReceipt: hash =>
        publicClient.waitForTransactionReceipt({
          hash,
          onReplaced: replacement =>
            onSubmitted?.({
              hash: replacement.transaction.hash,
              phase: 'create-node',
              replacementReason: replacement.reason,
            }),
        }),
      onHash: async hash => {
        logger.info(`节点创建交易已提交，哈希: ${hash}`);
        await onSubmitted?.({ hash, phase: 'create-node' });
      },
    });
    if (receipt.status !== 'success') {
      throw new Error(`创建节点交易已回滚: ${receipt.transactionHash}`);
    }
    logger.info(`交易已确认，哈希: ${receipt.transactionHash}`);
    
    const newNode = this.createdNodeFromReceipt(owner, receipt);
    await this.verifyCreatedNode(factory, owner, newNode);
    
    // 更新部署数据
    await contractsConfig.addSpender(newNode);
    assertCreatedSpenderMatchesPrediction(prediction, newNode);
    
    logger.info(`成功创建节点: ${newNode}`);
    return newNode;
  }

  // 设置批处理大小（仅节点 owner 可调用；调用方必须传入 owner 钱包）
  private async configureBatchSize(
    nodeAddress: Address,
    publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>,
    walletClient: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
    onSubmitted?: SubmissionRecorder
  ): Promise<void> {
    try {
      const processor = await getSyncEngine(nodeAddress, {
        public: publicClient,
        wallet: walletClient,
      });

      const version = (await processor.read.version()) as string;
      if (version.startsWith('EmptyLogic')) {
        logger.info(`节点仍使用 ${version}，保留初始化批处理大小`);
        return;
      }

      const onChainOwner = (await processor.read.owner()) as Address;
      const signer = walletClient.account.address;
      if (onChainOwner.toLowerCase() !== signer.toLowerCase()) {
        throw new Error(
          batchSizeSignerMismatchMessage(nodeAddress, onChainOwner, signer)
        );
      }

      await this.setBatchSizeAndVerify(
        processor,
        publicClient,
        walletClient,
        nodeAddress,
        onSubmitted
      );
    } catch (error: unknown) {
      if (error instanceof SubmittedTransactionUnresolvedError) {
        throw error;
      }
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.warn(`⚠️ 设置批处理大小失败: ${errorMessage}`);
      throw error;
    }
  }

  // 设置并验证批处理大小
  private async setBatchSizeAndVerify(
    processor: ProcessorContract,
    publicClient: Awaited<ReturnType<typeof viem.getPublicClient>>,
    walletClient: Awaited<ReturnType<typeof viem.getWalletClients>>[number],
    nodeAddress: Address,
    onSubmitted?: SubmissionRecorder
  ): Promise<void> {
    try {
      const { receipt } = await submitViemWrite({
        action: 'Node batch-size configuration',
        publicClient,
        walletClient,
        submit: account =>
          processor.write.setMaxBatchSize([
            BigInt(this.config.batchSize || 20),
          ], { account }),
        waitForReceipt: hash =>
          publicClient.waitForTransactionReceipt({
            hash,
            onReplaced: replacement =>
              onSubmitted?.({
                hash: replacement.transaction.hash,
                phase: 'set-batch-size',
                node: nodeAddress,
                replacementReason: replacement.reason,
              }),
          }),
        onHash: hash =>
          onSubmitted?.({
            hash,
            phase: 'set-batch-size',
            node: nodeAddress,
          }),
      });
      if (receipt.status !== 'success') {
        throw new Error(`批处理大小设置交易已回滚: ${receipt.transactionHash}`);
      }

      const currentBatchSize = await processor.read.maxBatchSize() as bigint;
      if (currentBatchSize !== BigInt(this.config.batchSize || 20)) {
        throw new NodeDeploymentError(
          '批处理大小设置验证失败',
          'BATCH_SIZE_VERIFICATION_FAILED',
          { expected: this.config.batchSize || 20, actual: currentBatchSize.toString() }
        );
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.includes('function selector was not recognized')) {
        logger.warn('⚠️ 合约不支持 setMaxBatchSize 函数');
      } else {
        throw error;
      }
    }
  }

  // 处理已存在节点的错误
  private async handleExistingNodeError(owner: Address): Promise<Address | null> {
    const factory = await getSyncNodeFactory(
      await contractsConfig.getContractAddress(ContractType.FACTORY)
    );
    const existingNode = (await factory.read.userToSpender([
      owner,
    ])) as Address;
    
    if (existingNode && existingNode !== ethers.ZeroAddress) {
      logger.info(`用户 ${owner} 已有数据节点: ${existingNode}`);
      this.cache.set(`node_${owner.toLowerCase()}`, existingNode);
      return existingNode;
    }
    return null;
  }

  async deployNode(
    owner: Address,
    onSubmitted?: SubmissionRecorder
  ): Promise<{ node: Address; batchSizeError?: string }> {
    try {
      const publicClient = await viem.getPublicClient();
      const walletClients = await viem.getWalletClients();
      const [walletClient] = walletClients;
      if (!walletClient?.account) {
        throw new Error('Node creation requires a Viem wallet account');
      }
      // 检查缓存
      const cachedNode = this.checkCachedNode(owner);
      if (cachedNode) return { node: cachedNode };

      // 获取工厂合约
      const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
      const factory = await getSyncNodeFactory(factoryAddress, {
        public: publicClient,
        wallet: walletClient,
      });

      // 检查是否已有节点
      const existingNode = await this.checkExistingNode(factory, owner);
      if (existingNode) return { node: existingNode };

      // 同一签名者的创建和配置交易必须串行，避免 nonce 竞争。
      const deployed = await this.writeExecutor.run(async () => {
        const createdNode = await this.createNewNode(
          factory,
          owner,
          publicClient,
          walletClient,
          onSubmitted
        );
        const ownerWallet = selectOwnerWallet(owner, walletClients);
        if (!ownerWallet) {
          logger.warn(
            `节点 ${createdNode} 的所有者 ${owner} 不在 Hardhat 配置签名者中；跳过所有者专属批处理大小配置`
          );
          return { node: createdNode };
        }
        try {
          await this.configureBatchSize(
            createdNode,
            publicClient,
            ownerWallet,
            onSubmitted
          );
          return { node: createdNode };
        } catch (error: unknown) {
          if (error instanceof SubmittedTransactionUnresolvedError) {
            throw error;
          }
          const batchSizeError =
            error instanceof Error ? error.message : String(error);
          logger.warn(
            `节点 ${createdNode} 已创建，但批处理大小配置失败（不回滚创建）: ${batchSizeError}`
          );
          return { node: createdNode, batchSizeError };
        }
      });

      // 区块浏览器验证仅适用于受支持的公共网络。
      const isLocalNetwork = network.name === 'localhost' || network.name === 'hardhat';
      if (process.env.VERIFY_AFTER_DEPLOY !== 'false' && !isLocalNetwork) {
        await verifyContract(deployed.node);
      }

      // 缓存结果
      this.cache.set(`node_${owner.toLowerCase()}`, deployed.node);

      return deployed;
    } catch (error: unknown) {
      if (error instanceof SubmittedTransactionUnresolvedError) {
        throw error;
      }
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      if (errorMessage.includes('UserAlreadyHasSpender')) {
        const existingNode = await this.handleExistingNodeError(owner);
        if (existingNode) return { node: existingNode };
      }
      
      throw new NodeDeploymentError(
        `部署节点失败: ${errorMessage}`,
        'NODE_DEPLOYMENT_FAILED',
        { owner, error }
      );
    }
  }

  async getNodeInfo(nodeAddress: Address): Promise<NodeInfo> {
    try {
      const processor = await viem.getContractAt(
        'contracts/logic/SyncEngineV2.sol:SyncEngineV2',
        nodeAddress
      );

      const [owner, batchSize] = await Promise.all([
        processor.read.owner() as Promise<Address>,
        processor.read.maxBatchSize() as Promise<bigint>
      ]);

      const implementation = await getImplementationAddress(nodeAddress);

      return {
        address: nodeAddress,
        owner,
        batchSize,
        implementation
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      return {
        address: nodeAddress,
        owner: '未知' as Address,
        batchSize: '未知',
        implementation: '未知',
        error: errorMessage
      };
    }
  }
}

// 主函数
async function main() {
  try {
    logger.info('开始执行节点创建脚本...');
    
    // 解析命令行参数
    const args = minimist(process.argv.slice(2), {
      string: ['env', 'resume', 'owner'],
      boolean: ['force', 'dryRun'],
      default: {}
    });

    logger.info('命令行参数:', args);

    // 显示帮助信息
    if (args.help || args.h) {
      showHelp();
      return;
    }

    // 显示环境信息
    if (args.info || args.i) {
      await showEnvironmentInfo();
      return;
    }

    const owner = (args.owner ?? process.env.NODE_OWNER) as Address | undefined;
    const hasExplicitOwners = Boolean(owner || process.env.NODE_OWNERS);
    // 创建配置对象
    const config: DeployerConfig = {
      batchSize: optionalPositiveInteger(
        args.batchSize ?? process.env.BATCH_SIZE,
        10,
        'batchSize'
      ),
      concurrency: optionalPositiveInteger(
        args.concurrency ?? process.env.CONCURRENCY,
        1,
        'concurrency'
      ),
      force: optionalBoolean(process.env.FORCE, args.force),
      dryRun: optionalBoolean(process.env.DRY_RUN, args.dryRun),
      env: args.env ?? process.env.NODE_ENV,
      file: hasExplicitOwners
        ? undefined
        : (args.file ?? process.env.NODE_FILE ?? 'addresses.txt'),
      resume: args.resume ?? process.env.RESUME_SESSION,
      owner
    };

    logger.info('配置信息:', config);

    // 验证配置
    validateConfig(config);
    logger.info('配置验证通过');

    // 创建部署器实例
    const deployer = new NodeDeployer(config);
    logger.info('部署器实例创建成功');

    // 执行部署
    await deployer.deployMultipleNodes();
    logger.info('节点部署完成');

  } catch (error) {
    if (error instanceof NodeDeploymentError) {
      logger.error(`部署错误 [${error.code}]:`, error.message);
      if (error.details) {
        logger.error('错误详情:', error.details);
      }
    } else {
      logger.error('未预期的错误:', error);
    }
    process.exit(1);
  }
}

// 执行主函数
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      logger.error(error);
      process.exit(1);
    });
}

// 导出
export {
  NodeDeployer,
  NodeDeploymentError,
  validateConfig,
  logger
};