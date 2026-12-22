// unified-deploy.ts - 统一的合约部署脚本
// 结合了deploy-local.ts和deploy.ts的功能
import hre, { network } from 'hardhat';
import type { WalletClient } from 'viem';
import {
  BaseError,
  formatEther,
  parseGwei,
  isAddress,
  keccak256,
  stringToHex,
  TransactionReceiptNotFoundError,
  zeroHash,
  Address,
  Hex,
} from 'viem';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { contractsConfig } from './contracts-config';
import {
  getAddressesByEnvironment,
  getEnvironmentInfo,
  resolvePermit2Address
} from './address-config';
import { checkAndSetGlobalFlag } from '../src/utils/globalFlag';
import { Environment } from './types';
import { logger } from './logger';
import {
  minimumDeployerBalance,
  runSecurityCheck,
  type SecurityCheckResult,
} from './production-security-check';
import { submitViemWrite } from './safety/hardhat-write-policy';
import { assertNoExistingPublicDeployment } from './safety/redeploy-guard';
import {
  DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
  saveDeploymentManifest,
  type ContractDeploymentEvidence,
  type DeploymentManifestV3,
  type RoleObservation,
  type SupportedChainId,
} from '../utils/deployments/index';
import timelockArtifact from '@openzeppelin/contracts/build/contracts/TimelockController.json';

// Define the DeploymentLogger interface here to match our implementation
interface DeploymentLogger {
  error(message: string): void;
  warn(message: string): void;
  success(message: string): void;
  info(message: string): void;
  log(message: string, level?: string): void;
}

interface NetworkConfig {
  url?: string;
}

// 设置默认环境变量
checkAndSetGlobalFlag('NODE_ENV_PRINTED_DEPLOY', () => {
  if (!process.env.NODE_ENV) {
    process.env.NODE_ENV = network.name;
    console.log(`${new Date().toISOString()} | INFO    | 使用环境: ${process.env.NODE_ENV}`);
  }
});

// 安全配置
const DEPLOY_ARTIFACTS_DIR = path.join(__dirname, '../deployments');
const ADMIN_THRESHOLD = 2;
const SECOND_ADMIN = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8'; // Hardhat第二个账户

// 环境控制
const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH = process.env.LOG_PATH ?? path.join(os.tmpdir(), '.deploy_log');
const SIMPLE_MODE = process.env.SIMPLE_MODE === 'true'; // 简化模式，类似deploy-local.ts

interface DeploymentTransactionConfig {
  confirmations?: number;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
}

function deploymentTransactionConfig(): DeploymentTransactionConfig {
  const config: DeploymentTransactionConfig = {};
  if (process.env.CONFIRMATIONS) {
    config.confirmations = Number(process.env.CONFIRMATIONS);
  } else if (network.name === 'localhost' || network.name === 'hardhat') {
    // Local Hardhat nodes may not produce another block after an auto-mined
    // transaction, so additional confirmation polling can wait indefinitely.
    config.confirmations = 0;
  }
  if (process.env.MAX_FEE_PER_GAS_GWEI) {
    config.maxFeePerGas = parseGwei(process.env.MAX_FEE_PER_GAS_GWEI);
  }
  if (process.env.MAX_PRIORITY_FEE_PER_GAS_GWEI) {
    config.maxPriorityFeePerGas = parseGwei(
      process.env.MAX_PRIORITY_FEE_PER_GAS_GWEI
    );
  }
  return config;
}

// 部署配置接口
interface DeploymentData {
  network: string;
  chainId: number;
  emptyLogicImpl: Address;
  spenderFactory: Address;
  /** DataNode implementation (default create template). */
  dataNodeImpl?: Address;
  /** SyncEngineV2 implementation (upgrade target; may also be template if pinned). */
  syncEngineImpl?: Address;
  deploymentTime: string;
  deployer: Address;
  admins: Address[];
  upgraders: Address[];
  environment: Environment;
  timestamp: number;
}

interface LocalGovernanceBootstrap {
  timelock: Address;
  minDelaySeconds: number;
}

interface ObservedDeployment {
  address: Address;
  constructorArguments: unknown[];
  transactionHash: `0x${string}`;
  blockNumber: number;
  blockHash: `0x${string}`;
  codeHash: `0x${string}`;
}

export class DeploymentLoggerImpl implements DeploymentLogger {
  private readonly logPath: string;

  constructor(networkName: string, customPath?: string) {
    this.logPath = customPath ?? LOG_PATH;

    try {
      // 确保部署目录存在
      if (!fs.existsSync(DEPLOY_ARTIFACTS_DIR)) {
        fs.mkdirSync(DEPLOY_ARTIFACTS_DIR, { recursive: true });
      }

      // 初始化日志文件
      const timestamp = new Date().toISOString();
      fs.appendFileSync(this.logPath, `\n--- ${networkName} 部署开始于 ${timestamp} ---\n`);
    } catch (err) {
      // Log the error but continue silently
      console.warn('Failed to initialize deployment directory:', err);
    }
  }
  log(message: string, level: string = 'info'): void {
    // 如果是简化模式，只有success和error级别的日志才会记录文件
    const shouldLog = !SIMPLE_MODE || level === 'success' || level === 'error';

    if (shouldLog) {
      try {
        const entry = `${new Date().toISOString()}|${level}|${message}\n`;
        fs.appendFileSync(this.logPath, entry);
      } catch (err) {
        // Log the error but continue silently
        console.warn('Failed to write to log file:', err);
      }
    }

    // 控制台输出处理
    if (level === 'success' || level === 'error') {
      console.log(`[${level.toUpperCase()}] ${message}`);
      // 如果是错误且DEBUG模式，额外输出到error流
      if (level === 'error' && DEBUG) {
        console.error(message);
      }
    } else if (VERBOSE) {
      console.log(`[${level.toUpperCase()}] ${message}`);
    }

    // 同时使用新的结构化日志记录
    switch (level) {
    case 'info': 
      logger.info(message); 
      break;
    case 'warn': 
      logger.warn(message); 
      break;
    case 'error': 
      logger.error(message); 
      break;
    case 'success': 
      logger.success(message); 
      break;
    default: 
      logger.debug(message);
    }
  }

  error(message: string): void {
    this.log(message, 'error');
  }

  warn(message: string): void {
    this.log(message, 'warn');
  }

  success(message: string): void {
    this.log(message, 'success');
  }

  info(message: string): void {
    this.log(message, 'info');
  }
}

export function describeError(error: unknown): string {
  if (error instanceof BaseError) {
    return error.details && error.details !== error.shortMessage
      ? `${error.shortMessage} (${error.details})`
      : error.shortMessage;
  }
  return error instanceof Error ? error.message : String(error);
}

// 网络诊断：连接失败时返回错误原因，成功返回 null
async function diagnoseNetworkConnection(): Promise<string | null> {
  console.log('\n===== 网络连接诊断 =====');
  console.log(`当前网络: ${network.name}`);

  try {
    const publicClient = await hre.viem.getPublicClient();
    console.log('尝试连接到网络...');

    // 测试连接
    const chainId = await publicClient.getChainId();
    const blockNumber = await publicClient.getBlockNumber();

    console.log('✅ 连接成功!');
    console.log(`链ID: ${chainId}`);
    console.log(`当前区块: ${blockNumber}`);

    // 如果是本地网络，提供更多信息
    if (network.name === 'localhost' || network.name === 'hardhat') {
      console.log('\n本地网络信息:');
      console.log(`- URL: ${(network.config as NetworkConfig).url ?? 'http://127.0.0.1:8545'}`);
      console.log('- 确认Hardhat节点是否正在运行 (npx hardhat node)');
    }

    return null;
  } catch (error: unknown) {
    const reason = describeError(error);
    console.log('❌ 网络连接失败!');
    console.log(`错误信息: ${reason}`);

    // 提供特定网络的故障排除指南
    if (network.name === 'localhost' || network.name === 'hardhat') {
      console.log('\n本地网络故障排除:');
      console.log('1. 确认本地节点是否正在运行: npx hardhat node');
      console.log('2. 确认URL配置是否正确 (默认: http://127.0.0.1:8545)');
      console.log('3. 尝试重启本地节点后再试');
    } else {
      console.log('\n网络连接故障排除:');
      console.log('1. 检查网络配置和RPC URL');
      console.log('2. 确认您的API密钥是否有效');
      console.log('3. 检查网络状态或尝试不同的RPC提供商');
    }

    return reason;
  }
}

async function validateCanonicalPermit2(): Promise<void> {
  const publicClient = await hre.viem.getPublicClient();
  const chainId = await publicClient.getChainId();

  if (chainId !== 1 && chainId !== 11155111) {
    return;
  }

  const permit2Address = resolvePermit2Address(chainId);
  const code = await publicClient.getCode({ address: permit2Address });
  if (!code || code === '0x') {
    throw new Error(
      `Canonical Permit2 ${permit2Address} has no code on chain ${chainId}; deployment aborted.`
    );
  }
}

// 解析命令行参数
function parseCommandLineArgs() {
  const args = process.argv.slice(2);
  for (const arg of args) {
    if (arg === '--simple') {
      process.env.SIMPLE_MODE = 'true';
    }
  }
}

// 初始化环境和日志
async function initializeEnvironment() {
  // 获取当前环境
  const envInfo = getEnvironmentInfo();
  const currentEnv = envInfo.name;

  console.log(`当前环境: ${currentEnv} (${envInfo.networkType})`);
  console.log(`当前网络: ${network.name}`);

  // 初始化合约配置模块
  if (!SIMPLE_MODE) {
    await contractsConfig.initialize();
  }

  return { currentEnv };
}

// 部署合约
async function deployContracts(
  adminMembers: Address[],
  upgraderMembers: Address[],
  logger: DeploymentLogger,
  options: {
    /** Public Timelock-only mode: after template pin, grant Timelock then renounce deployer ADMIN/UPGRADER */
    finalizeTimelockOnly?: Address;
  } = {}
) {
  const adminAddress = adminMembers[0];
  const upgraderAddress = upgraderMembers[0];
  if (!adminAddress || !upgraderAddress) {
    throw new Error('Deployment requires at least one admin and one upgrader');
  }
  const publicClient = await hre.viem.getPublicClient();
  const [walletClient] = await hre.viem.getWalletClients();
  if (!walletClient?.account) {
    throw new Error('Deployment wallet is unavailable');
  }
  const transactionConfig = deploymentTransactionConfig();
  const waitForReceipt = async (transactionHash: `0x${string}`) => {
    if (network.name !== 'localhost' && network.name !== 'hardhat') {
      return publicClient.waitForTransactionReceipt({
        hash: transactionHash,
        confirmations: transactionConfig.confirmations,
      });
    }

    const timeoutMs = Number(process.env.TX_TIMEOUT ?? 60_000);
    const deadline = Date.now() + timeoutMs;
    while (true) {
      try {
        return await publicClient.getTransactionReceipt({ hash: transactionHash });
      } catch (error) {
        if (!(error instanceof TransactionReceiptNotFoundError) || Date.now() >= deadline) {
          throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
  };
  const observe = async (
    address: Address,
    constructorArguments: unknown[],
    transactionHash?: `0x${string}`
  ): Promise<ObservedDeployment> => {
    if (!transactionHash) {
      throw new Error(`Missing deployment transaction hash for ${address}`);
    }
    const receipt = await waitForReceipt(transactionHash);
    if (receipt.status !== 'success' || receipt.contractAddress?.toLowerCase() !== address.toLowerCase()) {
      throw new Error(`Deployment receipt validation failed for ${address}`);
    }
    const code = await publicClient.getCode({ address });
    if (!code || code === '0x') {
      throw new Error(`No deployed code observed at ${address}`);
    }
    return {
      address,
      constructorArguments,
      transactionHash,
      blockNumber: Number(receipt.blockNumber),
      blockHash: receipt.blockHash,
      codeHash: keccak256(code),
    };
  };
  // 1. 部署初始逻辑实现
  console.log('\n开始部署基础处理模块...');
  logger.log('部署基础处理模块...');
  const feeConfig = {
    maxFeePerGas: transactionConfig.maxFeePerGas,
    maxPriorityFeePerGas: transactionConfig.maxPriorityFeePerGas,
  };
  const emptyArtifact = await hre.artifacts.readArtifact('EmptyLogic');
  const emptyDeployment = await submitViemWrite({
    action: 'EmptyLogic deployment',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account => walletClient.deployContract({
      account,
      abi: emptyArtifact.abi,
      bytecode: emptyArtifact.bytecode as Hex,
      args: [],
      ...feeConfig,
    }),
    onHash: hash => logger.log(`EmptyLogic 部署交易: ${hash}`, 'info'),
  });
  const emptyTransactionHash = emptyDeployment.hash;
  const emptyReceipt = emptyDeployment.receipt;
  if (!emptyReceipt.contractAddress) {
    throw new Error('EmptyLogic deployment receipt has no contract address');
  }
  const emptyLogicImpl = { address: emptyReceipt.contractAddress };
  const emptyLogicEvidence = await observe(
    emptyLogicImpl.address,
    [],
    emptyTransactionHash
  );
  logger.log(`基础模块部署地址: ${emptyLogicImpl.address}`, 'success');
  console.log(`基础模块部署地址: ${emptyLogicImpl.address}`);

  // 2. 部署工厂合约
  console.log('\n开始部署节点工厂...');
  logger.log('部署节点工厂...');
  const factoryConstructorArguments: Address[] = [
    emptyLogicImpl.address,
    adminAddress,
    upgraderAddress,
  ];
  const factoryArtifact = await hre.artifacts.readArtifact('SyncNodeFactory');
  const factoryDeployment = await submitViemWrite({
    action: 'SyncNodeFactory deployment',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account => walletClient.deployContract({
      account,
      abi: factoryArtifact.abi,
      bytecode: factoryArtifact.bytecode as Hex,
      args: factoryConstructorArguments,
      ...feeConfig,
    }),
    onHash: hash => logger.log(`SyncNodeFactory 部署交易: ${hash}`, 'info'),
  });
  const factoryTransactionHash = factoryDeployment.hash;
  const factoryReceipt = factoryDeployment.receipt;
  if (
    factoryDeployment.context.signerAddress.toLowerCase() !==
    emptyDeployment.context.signerAddress.toLowerCase()
  ) {
    throw new Error('Deployment signer changed between contract deployments');
  }
  if (!factoryReceipt.contractAddress) {
    throw new Error('SyncNodeFactory deployment receipt has no contract address');
  }
  const factory = { address: factoryReceipt.contractAddress };
  const factoryEvidence = await observe(
    factory.address,
    [...factoryConstructorArguments],
    factoryTransactionHash
  );
  logger.log(`节点工厂部署地址: ${factory.address}`, 'success');
  console.log(`节点工厂部署地址: ${factory.address}`);

  // Constructor only grants the primary admin/upgrader. Grant remaining *EOA*
  // members so manifest.roles.* matches on-chain hasRole. Public-chain Timelock
  // must NOT be in these lists during bootstrap — it receives Factory roles at
  // HANDOFF_STAGE=grant (unless GOVERNANCE_ROLES_TIMELOCK_ONLY finalize below).
  const roleAbi = [
    {
      type: 'function',
      name: 'ADMIN_ROLE',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ type: 'bytes32' }],
    },
    {
      type: 'function',
      name: 'UPGRADER_ROLE',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ type: 'bytes32' }],
    },
    {
      type: 'function',
      name: 'hasRole',
      stateMutability: 'view',
      inputs: [
        { name: 'role', type: 'bytes32' },
        { name: 'account', type: 'address' },
      ],
      outputs: [{ type: 'bool' }],
    },
    {
      type: 'function',
      name: 'grantRole',
      stateMutability: 'nonpayable',
      inputs: [
        { name: 'role', type: 'bytes32' },
        { name: 'account', type: 'address' },
      ],
      outputs: [],
    },
    {
      type: 'function',
      name: 'renounceRole',
      stateMutability: 'nonpayable',
      inputs: [
        { name: 'role', type: 'bytes32' },
        { name: 'callerConfirmation', type: 'address' },
      ],
      outputs: [],
    },
  ] as const;

  const adminRole = (await publicClient.readContract({
    address: factory.address,
    abi: roleAbi,
    functionName: 'ADMIN_ROLE',
  })) as Hex;
  const upgraderRole = (await publicClient.readContract({
    address: factory.address,
    abi: roleAbi,
    functionName: 'UPGRADER_ROLE',
  })) as Hex;

  const grantIfNeeded = async (
    role: Hex,
    roleLabel: string,
    account: Address
  ): Promise<void> => {
    const already = await publicClient.readContract({
      address: factory.address,
      abi: roleAbi,
      functionName: 'hasRole',
      args: [role, account],
    });
    if (already) {
      return;
    }
    await submitViemWrite({
      action: `Grant factory ${roleLabel} to ${account}`,
      publicClient: {
        getChainId: () => publicClient.getChainId(),
        waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
      },
      walletClient,
      submit: signer =>
        walletClient.writeContract({
          account: signer,
          address: factory.address,
          abi: roleAbi,
          functionName: 'grantRole',
          args: [role, account],
          ...feeConfig,
        }),
      onHash: hash =>
        logger.log(`grantRole(${roleLabel}, ${account}): ${hash}`, 'info'),
    });
    logger.log(`Granted ${roleLabel} to ${account}`, 'success');
  };

  for (const account of adminMembers) {
    await grantIfNeeded(adminRole, 'ADMIN_ROLE', account);
  }
  for (const account of upgraderMembers) {
    await grantIfNeeded(upgraderRole, 'UPGRADER_ROLE', account);
  }

  // DataNode-first: approve + pin DataNode as create template.
  // SyncEngineV2 is deployed and approved for upgrades; pin as template only if
  // PIN_SYNCENGINE_TEMPLATE=true (escape hatch for create-and-sync without upgrade).
  console.log('\n开始部署 DataNode 并设为工厂默认模板...');
  logger.log('部署 DataNode 实现...');
  const dataNodeArtifact = await hre.artifacts.readArtifact('DataNode');
  const dataNodeDeployment = await submitViemWrite({
    action: 'DataNode deployment',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account =>
      walletClient.deployContract({
        account,
        abi: dataNodeArtifact.abi,
        bytecode: dataNodeArtifact.bytecode as Hex,
        args: ['0x0000000000000000000000000000000000000000' as Address],
        ...feeConfig,
      }),
    onHash: hash => logger.log(`DataNode 部署交易: ${hash}`, 'info'),
  });
  if (!dataNodeDeployment.receipt.contractAddress) {
    throw new Error('DataNode deployment receipt has no contract address');
  }
  const dataNodeImpl = {
    address: dataNodeDeployment.receipt.contractAddress,
  };
  const dataNodeEvidence = await observe(
    dataNodeImpl.address,
    ['0x0000000000000000000000000000000000000000'],
    dataNodeDeployment.hash
  );
  logger.log(`DataNode 地址: ${dataNodeImpl.address}`, 'success');

  await submitViemWrite({
    action: 'Approve DataNode implementation',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account =>
      walletClient.writeContract({
        account,
        address: factory.address,
        abi: factoryArtifact.abi,
        functionName: 'approveImplementation',
        args: [dataNodeImpl.address, 1n],
        ...feeConfig,
      }),
    onHash: hash => logger.log(`approveImplementation(DataNode): ${hash}`, 'info'),
  });

  await submitViemWrite({
    action: 'Set factory implementationTemplate to DataNode',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account =>
      walletClient.writeContract({
        account,
        address: factory.address,
        abi: factoryArtifact.abi,
        functionName: 'setImplementationTemplate',
        args: [dataNodeImpl.address],
        ...feeConfig,
      }),
    onHash: hash =>
      logger.log(`setImplementationTemplate(DataNode): ${hash}`, 'info'),
  });
  logger.log(
    `implementationTemplate → ${dataNodeImpl.address} (DataNode)`,
    'success'
  );

  console.log('\n开始部署 SyncEngineV2（升级目标，默认不钉模板）...');
  logger.log('部署 SyncEngineV2 实现...');
  const syncArtifact = await hre.artifacts.readArtifact('SyncEngineV2');
  const syncDeployment = await submitViemWrite({
    action: 'SyncEngineV2 deployment',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account =>
      walletClient.deployContract({
        account,
        abi: syncArtifact.abi,
        bytecode: syncArtifact.bytecode as Hex,
        args: ['0x0000000000000000000000000000000000000000' as Address],
        ...feeConfig,
      }),
    onHash: hash => logger.log(`SyncEngineV2 部署交易: ${hash}`, 'info'),
  });
  if (!syncDeployment.receipt.contractAddress) {
    throw new Error('SyncEngineV2 deployment receipt has no contract address');
  }
  const syncEngineImpl = {
    address: syncDeployment.receipt.contractAddress,
  };
  const syncEngineEvidence = await observe(
    syncEngineImpl.address,
    ['0x0000000000000000000000000000000000000000'],
    syncDeployment.hash
  );
  logger.log(`SyncEngineV2 地址: ${syncEngineImpl.address}`, 'success');

  // Permit2 immutable consistency (both used address(0) → canonical)
  const permit2Abi = [
    {
      type: 'function',
      name: 'permit2',
      stateMutability: 'view',
      inputs: [],
      outputs: [{ type: 'address' }],
    },
  ] as const;
  const dataNodePermit2 = await publicClient.readContract({
    address: dataNodeImpl.address,
    abi: permit2Abi,
    functionName: 'permit2',
  });
  const syncPermit2 = await publicClient.readContract({
    address: syncEngineImpl.address,
    abi: permit2Abi,
    functionName: 'permit2',
  });
  if (
    (dataNodePermit2 as string).toLowerCase() !==
    (syncPermit2 as string).toLowerCase()
  ) {
    throw new Error(
      `Permit2 mismatch: DataNode=${dataNodePermit2} SyncEngineV2=${syncPermit2}`
    );
  }
  logger.log(`Permit2 consistent: ${dataNodePermit2}`, 'success');

  await submitViemWrite({
    action: 'Approve SyncEngineV2 implementation',
    publicClient: {
      getChainId: () => publicClient.getChainId(),
      waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
    },
    walletClient,
    submit: account =>
      walletClient.writeContract({
        account,
        address: factory.address,
        abi: factoryArtifact.abi,
        functionName: 'approveImplementation',
        args: [syncEngineImpl.address, 2n],
        ...feeConfig,
      }),
    onHash: hash =>
      logger.log(`approveImplementation(SyncEngineV2): ${hash}`, 'info'),
  });

  const pinSyncEngine = process.env.PIN_SYNCENGINE_TEMPLATE === 'true';
  if (pinSyncEngine) {
    await submitViemWrite({
      action: 'Pin SyncEngineV2 as implementationTemplate (escape hatch)',
      publicClient: {
        getChainId: () => publicClient.getChainId(),
        waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
      },
      walletClient,
      submit: account =>
        walletClient.writeContract({
          account,
          address: factory.address,
          abi: factoryArtifact.abi,
          functionName: 'setImplementationTemplate',
          args: [syncEngineImpl.address],
          ...feeConfig,
        }),
      onHash: hash =>
        logger.log(`setImplementationTemplate(SyncEngineV2): ${hash}`, 'info'),
    });
    logger.log(
      `implementationTemplate → ${syncEngineImpl.address} (PIN_SYNCENGINE_TEMPLATE)`,
      'success'
    );
  } else {
    logger.log(
      'SyncEngineV2 approved for upgrades; template remains DataNode',
      'info'
    );
  }

  // GOVERNANCE_ROLES_TIMELOCK_ONLY: deploy used temporary deployer ADMIN so
  // setImplementationTemplate could run; now move ADMIN/UPGRADER to Timelock
  // and renounce the deployer EOA ops roles (DEFAULT_ADMIN stays for handoff).
  let roleAdmins = [...adminMembers];
  let roleUpgraders = [...upgraderMembers];
  const timelockOnlyTarget = options.finalizeTimelockOnly;
  if (timelockOnlyTarget) {
    const deployer = walletClient.account.address as Address;
    logger.log(
      `Timelock-only finalize: grant ADMIN/UPGRADER to ${timelockOnlyTarget}, renounce deployer ops roles`,
      'info'
    );
    await grantIfNeeded(adminRole, 'ADMIN_ROLE', timelockOnlyTarget);
    await grantIfNeeded(upgraderRole, 'UPGRADER_ROLE', timelockOnlyTarget);

    const renounceIfHeld = async (role: Hex, roleLabel: string): Promise<void> => {
      const held = await publicClient.readContract({
        address: factory.address,
        abi: roleAbi,
        functionName: 'hasRole',
        args: [role, deployer],
      });
      if (!held) {
        return;
      }
      await submitViemWrite({
        action: `Renounce factory ${roleLabel} as ${deployer}`,
        publicClient: {
          getChainId: () => publicClient.getChainId(),
          waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
        },
        walletClient,
        submit: signer =>
          walletClient.writeContract({
            account: signer,
            address: factory.address,
            abi: roleAbi,
            functionName: 'renounceRole',
            args: [role, deployer],
            ...feeConfig,
          }),
        onHash: hash =>
          logger.log(`renounceRole(${roleLabel}): ${hash}`, 'info'),
      });
      logger.log(`Renounced ${roleLabel} for deployer`, 'success');
    };

    await renounceIfHeld(adminRole, 'ADMIN_ROLE');
    await renounceIfHeld(upgraderRole, 'UPGRADER_ROLE');
    roleAdmins = [timelockOnlyTarget];
    roleUpgraders = [timelockOnlyTarget];
  }

  let localGovernance: LocalGovernanceBootstrap | undefined;
  const chainId = await publicClient.getChainId();
  const isLocalChain = chainId === 31337;
  const bootstrapGovernance =
    isLocalChain && process.env.LOCAL_BOOTSTRAP_GOVERNANCE !== 'false';

  if (bootstrapGovernance) {
    console.log('\n开始本地 Timelock 引导部署...');
    logger.log('Deploying local TimelockController for ops readiness...');
    const minDelaySeconds = Math.max(
      1,
      Number(process.env.LOCAL_TIMELOCK_MIN_DELAY_SECONDS ?? 1)
    );
    const deployer = walletClient.account.address;
    const timelockDeployment = await submitViemWrite({
      action: 'Local TimelockController deployment',
      publicClient: {
        getChainId: () => publicClient.getChainId(),
        waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
      },
      walletClient,
      submit: account =>
        walletClient.deployContract({
          account,
          abi: timelockArtifact.abi,
          bytecode: timelockArtifact.bytecode as Hex,
          args: [
            BigInt(minDelaySeconds),
            [deployer],
            [deployer],
            deployer,
          ],
          ...feeConfig,
        }),
      onHash: hash => logger.log(`Timelock 部署交易: ${hash}`, 'info'),
    });
    if (!timelockDeployment.receipt.contractAddress) {
      throw new Error('Timelock deployment receipt has no contract address');
    }
    const timelockAddress = timelockDeployment.receipt.contractAddress;
    const timelockEvidence = await observe(
      timelockAddress,
      [minDelaySeconds, [deployer], [deployer], deployer],
      timelockDeployment.hash
    );
    logger.log(`Timelock 地址: ${timelockAddress}`, 'success');

    const defaultAdminRole = zeroHash;
    // Factory: Timelock holds DEFAULT_ADMIN / ADMIN / UPGRADER (deployer keeps EOA roles for local ops).
    for (const [role, label] of [
      [defaultAdminRole, 'DEFAULT_ADMIN_ROLE'],
      [adminRole, 'ADMIN_ROLE'],
      [upgraderRole, 'UPGRADER_ROLE'],
    ] as const) {
      await grantIfNeeded(role, `${label}→Timelock`, timelockAddress);
    }

    // Timelock self-admin (ops: timelock_self_admin).
    const timelockRoleAbi = [
      {
        type: 'function',
        name: 'DEFAULT_ADMIN_ROLE',
        stateMutability: 'view',
        inputs: [],
        outputs: [{ type: 'bytes32' }],
      },
      {
        type: 'function',
        name: 'hasRole',
        stateMutability: 'view',
        inputs: [
          { name: 'role', type: 'bytes32' },
          { name: 'account', type: 'address' },
        ],
        outputs: [{ type: 'bool' }],
      },
      {
        type: 'function',
        name: 'grantRole',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'role', type: 'bytes32' },
          { name: 'account', type: 'address' },
        ],
        outputs: [],
      },
      {
        type: 'function',
        name: 'renounceRole',
        stateMutability: 'nonpayable',
        inputs: [
          { name: 'role', type: 'bytes32' },
          { name: 'callerConfirmation', type: 'address' },
        ],
        outputs: [],
      },
    ] as const;
    const tlAdminRole = (await publicClient.readContract({
      address: timelockAddress,
      abi: timelockRoleAbi,
      functionName: 'DEFAULT_ADMIN_ROLE',
    })) as Hex;
    const timelockIsSelfAdmin = await publicClient.readContract({
      address: timelockAddress,
      abi: timelockRoleAbi,
      functionName: 'hasRole',
      args: [tlAdminRole, timelockAddress],
    });
    if (!timelockIsSelfAdmin) {
      await submitViemWrite({
        action: 'Grant Timelock DEFAULT_ADMIN to self',
        publicClient: {
          getChainId: () => publicClient.getChainId(),
          waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
        },
        walletClient,
        submit: account =>
          walletClient.writeContract({
            account,
            address: timelockAddress,
            abi: timelockRoleAbi,
            functionName: 'grantRole',
            args: [tlAdminRole, timelockAddress],
            ...feeConfig,
          }),
      });
    }
    const deployerIsTlAdmin = await publicClient.readContract({
      address: timelockAddress,
      abi: timelockRoleAbi,
      functionName: 'hasRole',
      args: [tlAdminRole, deployer],
    });
    if (deployerIsTlAdmin) {
      await submitViemWrite({
        action: 'Renounce Timelock DEFAULT_ADMIN as deployer',
        publicClient: {
          getChainId: () => publicClient.getChainId(),
          waitForTransactionReceipt: ({ hash }) => waitForReceipt(hash),
        },
        walletClient,
        submit: account =>
          walletClient.writeContract({
            account,
            address: timelockAddress,
            abi: timelockRoleAbi,
            functionName: 'renounceRole',
            args: [tlAdminRole, deployer],
            ...feeConfig,
          }),
      });
    }

    localGovernance = { timelock: timelockAddress, minDelaySeconds };
    logger.log(
      `Local governance: timelock=${timelockAddress} minDelay=${minDelaySeconds}s`,
      'success'
    );

    const evidenceWithTimelock: Record<string, ObservedDeployment> = {
      emptyLogic: emptyLogicEvidence,
      factory: factoryEvidence,
      dataNode: dataNodeEvidence,
      syncEngine: syncEngineEvidence,
      timelock: timelockEvidence,
    };

    return {
      deployerAddress: emptyDeployment.context.signerAddress,
      emptyLogicImpl: emptyLogicImpl.address,
      factory: factory.address,
      dataNodeImpl: dataNodeImpl.address,
      syncEngineImpl: syncEngineImpl.address,
      localGovernance,
      evidence: evidenceWithTimelock,
      roleAdmins,
      roleUpgraders,
    };
  }

  const evidenceWithoutTimelock: Record<string, ObservedDeployment> = {
    emptyLogic: emptyLogicEvidence,
    factory: factoryEvidence,
    dataNode: dataNodeEvidence,
    syncEngine: syncEngineEvidence,
  };

  return {
    deployerAddress: emptyDeployment.context.signerAddress,
    emptyLogicImpl: emptyLogicImpl.address,
    factory: factory.address,
    dataNodeImpl: dataNodeImpl.address,
    syncEngineImpl: syncEngineImpl.address,
    evidence: evidenceWithoutTimelock,
    roleAdmins,
    roleUpgraders,
  };
}

// 保存部署数据
async function saveDeploymentData(
  deploymentData: DeploymentData,
  contractEvidence: Record<string, ObservedDeployment>,
  logger: DeploymentLogger,
  localGovernance?: LocalGovernanceBootstrap
) {
  // 确保部署目录存在
  if (!fs.existsSync(DEPLOY_ARTIFACTS_DIR)) {
    fs.mkdirSync(DEPLOY_ARTIFACTS_DIR, { recursive: true });
  }

  // 使用合约配置模块更新部署数据（非简化模式）
  if (!SIMPLE_MODE) {
    await contractsConfig.updateDeploymentData(deploymentData);
  }

  // 保存部署信息
  const deploymentPath = path.join(DEPLOY_ARTIFACTS_DIR, `${network.name}-deployment.json`);
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentData, null, 2));

  if ([1, 11155111, 31337].includes(deploymentData.chainId)) {
    const publicClient = await hre.viem.getPublicClient();
    const governance: DeploymentManifestV3['governance'] = {};
    const isLocalChain = deploymentData.chainId === 31337;

    const maybeAddress = async (
      value: string | undefined
    ): Promise<Address | undefined> => {
      if (!value || !isAddress(value)) {
        return undefined;
      }
      const address = value as Address;
      if (!isLocalChain) {
        return address;
      }
      // Localhost: only record governance addresses that actually have code.
      const code = await publicClient.getCode({ address });
      if (!code || code === '0x') {
        return undefined;
      }
      return address;
    };

    const safe = await maybeAddress(process.env.SAFE_ADDRESS);
    let timelock = await maybeAddress(process.env.TIMELOCK_ADDRESS);
    let minDelayFromEnv = process.env.TIMELOCK_MIN_DELAY_SECONDS;

    // Local bootstrap Timelock takes precedence over .env Sepolia addresses.
    if (localGovernance) {
      timelock = localGovernance.timelock;
      minDelayFromEnv = String(localGovernance.minDelaySeconds);
    }

    if (safe) {
      governance.safe = safe;
    }
    if (timelock) {
      governance.timelock = timelock;
    }
    // minDelay only when a Timelock address is actually recorded.
    if (timelock && minDelayFromEnv) {
      governance.minDelaySeconds = Number(minDelayFromEnv);
    }

    if (isLocalChain) {
      if (governance.safe || governance.timelock) {
        logger.log(
          `Local governance recorded: ${JSON.stringify(governance)}`,
          'info'
        );
      } else {
        logger.log(
          'Local governance left empty (no on-chain Safe/Timelock code)',
          'info'
        );
        console.log(
          'Local governance left empty (no on-chain Safe/Timelock code)'
        );
      }
    }

    const observedBlock = await publicClient.getBlock();
    const roleAbi = [{
      type: 'function',
      name: 'hasRole',
      stateMutability: 'view',
      inputs: [
        { name: 'role', type: 'bytes32' },
        { name: 'account', type: 'address' },
      ],
      outputs: [{ type: 'bool' }],
    }] as const;
    const roleTargets = [
      { role: zeroHash, account: deploymentData.deployer as Address },
      ...deploymentData.admins.map((account) => ({
        role: keccak256(stringToHex('ADMIN_ROLE')),
        account,
      })),
      ...deploymentData.upgraders.map((account) => ({
        role: keccak256(stringToHex('UPGRADER_ROLE')),
        account,
      })),
    ].filter((entry): entry is { role: `0x${string}`; account: Address } =>
      Boolean(entry.account)
    );
    const roleObservations: RoleObservation[] = [];
    for (const entry of roleTargets) {
      roleObservations.push({
        contract: deploymentData.spenderFactory,
        role: entry.role,
        account: entry.account,
        granted: await publicClient.readContract({
          address: deploymentData.spenderFactory,
          abi: roleAbi,
          functionName: 'hasRole',
          args: [entry.role, entry.account],
        }),
      });
    }
    const manifest: DeploymentManifestV3 = {
      schemaVersion: DEPLOYMENT_EVIDENCE_SCHEMA_VERSION,
      chainId: deploymentData.chainId as SupportedChainId,
      network: deploymentData.network,
      environment: deploymentData.environment,
      contracts: {
        emptyLogic: deploymentData.emptyLogicImpl,
        factory: deploymentData.spenderFactory,
        ...(deploymentData.syncEngineImpl
          ? { syncEngineImplementation: deploymentData.syncEngineImpl }
          : {}),
        permit2: resolvePermit2Address(deploymentData.chainId),
      },
      governance,
      deployment: {
        deployer: deploymentData.deployer,
        timestamp: deploymentData.deploymentTime,
        confirmations: Number(process.env.CONFIRMATIONS ?? 0),
        ...(contractEvidence.factory
          ? { blockNumber: contractEvidence.factory.blockNumber }
          : {}),
      },
      roles: {
        admins: deploymentData.admins,
        upgraders: deploymentData.upgraders,
      },
      nodes: [],
      evidence: {
        capturedAt: new Date().toISOString(),
        observedBlockNumber: Number(observedBlock.number),
        observedBlockHash: observedBlock.hash,
        contracts: contractEvidence as Record<string, ContractDeploymentEvidence>,
        roles: roleObservations,
      },
    };
    saveDeploymentManifest(manifest);
  }

  logger.log(`部署信息已保存至: ${deploymentPath}`, 'success');
  console.log(`\n部署信息已保存至: ${deploymentPath}`);
}

// 执行安全检查
export async function performSecurityCheck(
  logger: DeploymentLogger,
  runCheck: () => Promise<SecurityCheckResult> = runSecurityCheck
): Promise<void> {
  const isProductionEnv = process.env.NODE_ENV === 'production';
  const isMainnet = ['mainnet', 'sepolia'].includes(network.name);

  if (!(isProductionEnv || isMainnet)) {
    logger.success('✅ 安全检查通过');
    return;
  }

  const result = await runCheck();
  if (!result.passed) {
    throw new Error(`安全检查未通过: ${result.failures.join('; ')}`);
  }

  logger.success('✅ 安全检查通过');
  console.log('✅ 安全检查通过');
}

// 准备部署环境
async function prepareDeployment(currentEnv: string, logger: DeploymentLogger): Promise<{
  deployerAddress: string;
  adminMembers: Address[];
  upgraderMembers: Address[];
  finalizeTimelockOnly?: Address;
}> {
  try {
    await validateEnvironment(logger);

    const { viem } = hre;
    const [deployer] = await viem.getWalletClients();
    const deployerAddress = deployer.account?.address;

    if (!deployerAddress) {
      throw new Error('钱包账户未初始化');
    }

    logger.log(`部署账户: ${deployerAddress}`, 'info');
    console.log(`部署账户: ${deployerAddress}`);

    // 余额检查
    await checkBalance(deployer, logger);

    // Public-chain role policy:
    // - Default bootstrap: constructor ADMIN/UPGRADER = deployer EOA so
    //   createNode/update can run before handoff. Timelock is recorded under
    //   governance.timelock only and receives Factory roles at HANDOFF_STAGE=grant.
    // - GOVERNANCE_ROLES_TIMELOCK_ONLY=true: deployer keeps temporary ADMIN/UPGRADER
    //   through setImplementationTemplate, then roles move to Timelock and deployer
    //   renounces ADMIN/UPGRADER (DEFAULT_ADMIN remains for handoff renounce).
    const isPublicNetwork =
      network.name === 'mainnet' || network.name === 'sepolia';
    const timelockAddress = process.env.TIMELOCK_ADDRESS as Address | undefined;
    const timelockOnly =
      process.env.GOVERNANCE_ROLES_TIMELOCK_ONLY === 'true';
    let adminMembers: Address[];
    let upgraderMembers: Address[];
    let finalizeTimelockOnly: Address | undefined;
    if (isPublicNetwork && timelockAddress) {
      if (!isAddress(timelockAddress)) {
        throw new Error('TIMELOCK_ADDRESS must be a valid address');
      }
      // Never put Timelock into bootstrap grant lists — that would grant roles
      // before handoff and break the documented grant/renounce sequence.
      adminMembers = [deployerAddress as Address];
      upgraderMembers = [deployerAddress as Address];
      if (timelockOnly) {
        finalizeTimelockOnly = timelockAddress;
        logger.log(
          'GOVERNANCE_ROLES_TIMELOCK_ONLY: temporary deployer ADMIN/UPGRADER, then Timelock finalize',
          'warn'
        );
        console.log(
          '⚠️ GOVERNANCE_ROLES_TIMELOCK_ONLY: after template pin, ' +
            'Timelock holds ADMIN/UPGRADER; deployer EOA cannot create/upgrade'
        );
      } else {
        logger.log(
          'Bootstrap: deployer is temporary ADMIN/UPGRADER; Timelock roles deferred to handoff',
          'info'
        );
        console.log(
          'Bootstrap roles: deployer (temporary). Timelock recorded for handoff only.'
        );
      }
    } else {
      adminMembers = await getAdminAddresses(deployerAddress, currentEnv);
      upgraderMembers = [deployerAddress as Address];
    }

    // 简化模式下不强制要求多个管理员
    if (!SIMPLE_MODE && !isPublicNetwork &&
        adminMembers.length < ADMIN_THRESHOLD) {
      throw new Error(`安全配置要求至少 ${ADMIN_THRESHOLD} 个管理员地址`);
    }

    logger.log(`管理员: ${adminMembers.join(', ')}`, 'info');
    console.log(`管理员: ${adminMembers.join(', ')}`);

    logger.log(`升级者: ${upgraderMembers.join(', ')}`, 'info');
    console.log(`升级者: ${upgraderMembers.join(', ')}`);
    if (finalizeTimelockOnly) {
      logger.log(`Timelock-only finalize target: ${finalizeTimelockOnly}`, 'info');
    }

    return {
      deployerAddress,
      adminMembers,
      upgraderMembers,
      finalizeTimelockOnly,
    };
  } catch (error) {
    throw new Error(`准备部署失败: ${describeError(error)}`);
  }
}

async function main() {
  const { viem } = hre;
  console.log('========== 部署脚本启动 ==========');

  const logger = new DeploymentLoggerImpl(network.name);
  logger.info('部署脚本启动');

  try {
    const { currentEnv } = await initializeEnvironment();

    // 解析命令行参数
    parseCommandLineArgs();

    const redeployGuard = await assertNoExistingPublicDeployment({
      networkName: network.name,
      legacyRecordPath: path.join(DEPLOY_ARTIFACTS_DIR, `${network.name}-deployment.json`),
      manifestRootDirectory: process.cwd(),
      allowRedeploy: process.env.ALLOW_REDEPLOY,
      getChainId: async () => (await viem.getPublicClient()).getChainId(),
      getCode: async address => (await viem.getPublicClient()).getCode({ address }),
    });
    if (redeployGuard.status === 'redeploy') {
      logger.warn(
        `ALLOW_REDEPLOY=${network.name}: 将覆盖现有部署，旧记录已归档: ${redeployGuard.archived.join(', ')}`
      );
    }

    await performSecurityCheck(logger);

    // 简化模式仅允许跳过本地诊断；公开网络始终执行完整预检。
    const simpleLocal =
      SIMPLE_MODE && (network.name === 'localhost' || network.name === 'hardhat');
    if (!simpleLocal) {
      const connectionError = await diagnoseNetworkConnection();
      if (connectionError) {
        throw new Error(`网络连接诊断失败: ${connectionError}`);
      }
    }

    await validateCanonicalPermit2();

    logger.log(`环境: ${currentEnv}`, 'info');

    const { adminMembers, upgraderMembers, finalizeTimelockOnly } =
      await prepareDeployment(currentEnv, logger);

    // 部署合约（构造函数授予首位 admin/upgrader；其余 EOA 在部署后 grantRole）
    const {
      deployerAddress: actualDeployerAddress,
      emptyLogicImpl,
      factory,
      dataNodeImpl,
      syncEngineImpl,
      localGovernance,
      evidence,
      roleAdmins,
      roleUpgraders,
    } = await deployContracts(adminMembers, upgraderMembers, logger, {
      finalizeTimelockOnly,
    });

    // 获取链ID
    const publicClient = await viem.getPublicClient();
    const chainId = await publicClient.getChainId();

    // 准备部署数据（roles 与链上最终 hasRole 一致；Timelock-only 写 Timelock）
    const deploymentData: DeploymentData = {
      network: network.name,
      chainId: chainId,
      emptyLogicImpl: emptyLogicImpl,
      spenderFactory: factory,
      dataNodeImpl,
      syncEngineImpl,
      deploymentTime: new Date().toISOString(),
      deployer: actualDeployerAddress,
      admins: roleAdmins,
      upgraders: roleUpgraders,
      environment: currentEnv,
      timestamp: Math.floor(Date.now() / 1000)
    };

    // 保存部署数据
    await saveDeploymentData(
      deploymentData,
      evidence,
      logger,
      localGovernance
    );

    logger.log('部署完成', 'success');
    console.log('\n=== 部署过程完成 ===');
    console.log('\n下一步您可以运行以下命令创建同步节点:');
    console.log(`npx hardhat run scripts/createNode.ts --network ${network.name}`);
  } catch (error: unknown) {
    logger.error(`部署失败: ${describeError(error)}`);
    throw error;
  }
}

// 环境校验函数
async function validateEnvironment(logger: DeploymentLogger) {
  // 设置NO_ENV_LOG环境变量，避免在getActiveEnvironment()中重复输出环境信息
  process.env.NO_ENV_LOG = 'true';

  // 获取当前环境
  const isPublicNetwork =
    network.name === 'mainnet' || network.name === 'sepolia';
  const isLocalNetwork = network.name === 'localhost' || network.name === 'hardhat';

  if (isPublicNetwork) {
    const requiredVars = [
      'DEPLOYER_PRIVATE_KEY',
      'SAFE_ADDRESS',
      'TIMELOCK_ADDRESS',
      'TIMELOCK_MIN_DELAY_SECONDS',
      'CONFIRMATIONS',
      'MAX_FEE_PER_GAS_GWEI',
      'MAX_PRIORITY_FEE_PER_GAS_GWEI',
    ];
    const missing = requiredVars.filter(v => !process.env[v]);

    if (missing.length > 0) {
      throw new Error(`缺少必要的环境变量: ${missing.join(', ')}`);
    }
    if (!isAddress(process.env.SAFE_ADDRESS!) ||
        !isAddress(process.env.TIMELOCK_ADDRESS!)) {
      throw new Error('SAFE_ADDRESS 和 TIMELOCK_ADDRESS 必须是有效地址');
    }
    for (const variable of [
      'CONFIRMATIONS',
      'TIMELOCK_MIN_DELAY_SECONDS',
      'MAX_FEE_PER_GAS_GWEI',
      'MAX_PRIORITY_FEE_PER_GAS_GWEI',
    ]) {
      const value = Number(process.env[variable]);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`${variable} 必须是正数`);
      }
    }
    const publicClient = await hre.viem.getPublicClient();
    const fees = await publicClient.estimateFeesPerGas();
    const maxFeeCap = parseGwei(process.env.MAX_FEE_PER_GAS_GWEI!);
    const priorityFeeCap = parseGwei(
      process.env.MAX_PRIORITY_FEE_PER_GAS_GWEI!
    );
    if (fees.maxFeePerGas > maxFeeCap) {
      throw new Error('当前 maxFeePerGas 超过配置的安全上限');
    }
    if (fees.maxPriorityFeePerGas > priorityFeeCap) {
      throw new Error('当前 maxPriorityFeePerGas 超过配置的安全上限');
    }
    if (process.env.VERIFY === 'true' && !process.env.ETHERSCAN_API_KEY) {
      throw new Error('VERIFY=true 时必须配置 ETHERSCAN_API_KEY');
    }
    if (!process.env.ETHERSCAN_API_KEY) {
      logger.log('未配置 ETHERSCAN_API_KEY，部署后无法自动验证合约源码', 'info');
    }
  } else if (isLocalNetwork) {
    // 本地网络环境，提示使用默认私钥
    logger.log('本地网络环境，使用Hardhat默认私钥', 'info');
    console.log('本地网络环境，使用Hardhat默认私钥');
  }

  logger.log('环境校验通过', 'success');
}

// 账户余额检查
async function checkBalance(client: WalletClient, logger: DeploymentLogger) {
  const publicClient = await hre.viem.getPublicClient();
  if (!client.account) {
    throw new Error('钱包账户未初始化');
  }

  // 检查是否为本地网络
  const isLocalNetwork = network.name === 'localhost' || network.name === 'hardhat';
  const minBalance = minimumDeployerBalance(isLocalNetwork ? 'mainnet' : network.name);

  // 获取余额
  const balance = await publicClient.getBalance({ address: client.account.address });

  // 记录余额信息
  logger.log(`账户余额: ${formatEther(balance)} ETH`, 'info');
  console.log(`账户余额: ${formatEther(balance)} ETH`);

  // 本地网络环境使用更宽松的余额检查
  if (isLocalNetwork) {
    // 本地网络通常有足够余额，只检查是否有任何余额
    if (balance === 0n) {
      throw new Error('本地网络账户余额为零，可能未正确设置');
    }
    // 如果有余额，则通过检查，但记录余额是否足以在生产环境中使用
    if (balance < minBalance) {
      logger.log(`本地网络环境: 当前余额 ${formatEther(balance)} ETH，小于生产环境建议最低值 ${formatEther(minBalance)} ETH`, 'info');
      console.log(`提示: 当前余额在生产环境中可能不足，推荐至少 ${formatEther(minBalance)} ETH`);
    }
    return;
  }

  // 非本地网络，执行严格余额检查
  if (balance < minBalance) {
    throw new Error(`余额不足，需要至少 ${formatEther(minBalance)} ETH`);
  }
}

// 获取管理员地址
async function getAdminAddresses(deployerAddress: string, env: string = 'development'): Promise<Address[]> {
  // 基础管理员列表
  let adminMembers: Address[] = [deployerAddress as Address];

  // 如果是简化模式，总是添加第二个Hardhat账户作为管理员
  if (SIMPLE_MODE && !adminMembers.some(addr => addr.toLowerCase() === SECOND_ADMIN.toLowerCase())) {
    adminMembers.push(SECOND_ADMIN as Address);
    return adminMembers;
  }

  // 从环境配置获取管理员
  const envAddresses = getAddressesByEnvironment(env as Environment);
  if (envAddresses && envAddresses.length > 0) {
    // 确保部署者地址始终是管理员，避免重复添加
    adminMembers = [
      deployerAddress as Address,
      ...envAddresses.filter(addr => addr.toLowerCase() !== deployerAddress.toLowerCase())
    ];
  }

  // 检查是否提供了第二个管理员地址
  const secondAdmin = process.env.SECOND_ADMIN ?? SECOND_ADMIN;
  if (secondAdmin && isAddress(secondAdmin) &&
      !adminMembers.some(addr => addr.toLowerCase() === secondAdmin.toLowerCase())) {
    adminMembers.push(secondAdmin);
  }

  // 检查是否提供了其他管理员地址
  const additionalAdmins = process.env.ADDITIONAL_ADMINS?.split(',') || [];
  for (const addr of additionalAdmins) {
    if (isAddress(addr) &&
        !adminMembers.some(existingAddr => existingAddr.toLowerCase() === addr.toLowerCase())) {
      adminMembers.push(addr);
    }
  }

  return adminMembers;
}

// 如果直接运行此脚本，执行main()
if (require.main === module) {
  main()
    .then(() => process.exit(0))
    .catch((error) => {
      console.error('部署失败:', error);
      process.exit(1);
    });
}

// Global log function that delegates to the logger is not needed 
// since DeploymentLoggerImpl already implements the log functionality
