// contracts-config.ts
// 合约地址配置与管理工具
import { Address } from 'viem';
import fs from 'fs/promises';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import { ethers, network } from 'hardhat';
import { GOVERNANCE_ROLES } from '../utils/governance';
// 修改 chalk 的导入方式
import chalk from 'chalk';
// 导入环境控制功能
import { getActiveEnvironment, Environment } from './address-config';

// 合约类型定义
export enum ContractType {
  FACTORY = 'factory',
  EMPTY_IMPL = 'emptyImpl',
  SYNC_ENGINE = 'syncEngine',
  SYNC_ENGINE_WITH_PERMIT = 'syncEngineWithPermit',
  DATA_NODE = 'dataNode',
  PROXY_ADMIN = 'proxyAdmin'
}

// 字段名映射配置 - 用于适配不同命名风格的部署数据
const DefaultFieldNameMapping: Record<ContractType, string[]> = {
  [ContractType.FACTORY]: ['spenderFactory', 'factoryAddress', 'factory'],
  [ContractType.EMPTY_IMPL]: ['emptyLogicImpl', 'emptyImpl', 'initialImpl'],
  [ContractType.SYNC_ENGINE]: ['stealthLogicImpl', 'syncEngineImpl', 'implementation', 'newImpl'],
  [ContractType.SYNC_ENGINE_WITH_PERMIT]: ['permitImpl', 'syncEngineWithPermitImpl', 'permitImplementation'],
  [ContractType.DATA_NODE]: ['dataNode', 'proxyAddress', 'proxyImpl'],
  [ContractType.PROXY_ADMIN]: ['proxyAdmin', 'adminAddress']
};

// 根据环境的默认合约地址
const DefaultAddresses: Record<Environment, Record<ContractType, Address>> = {
  development: {
    [ContractType.FACTORY]: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512' as Address,
    [ContractType.EMPTY_IMPL]: '0x5fbdb2315678afecb367f032d93f642f64180aa3' as Address,
    [ContractType.SYNC_ENGINE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.SYNC_ENGINE_WITH_PERMIT]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.DATA_NODE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.PROXY_ADMIN]: '0xCafac3dD18aC6c6e92c921884f9E4176737C052c' as Address,
  },
  testnet: {
    [ContractType.FACTORY]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.EMPTY_IMPL]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.SYNC_ENGINE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.SYNC_ENGINE_WITH_PERMIT]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.DATA_NODE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.PROXY_ADMIN]: '0x0000000000000000000000000000000000000000' as Address,
  },
  mainnet: {
    [ContractType.FACTORY]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.EMPTY_IMPL]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.SYNC_ENGINE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.SYNC_ENGINE_WITH_PERMIT]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.DATA_NODE]: '0x0000000000000000000000000000000000000000' as Address,
    [ContractType.PROXY_ADMIN]: '0x0000000000000000000000000000000000000000' as Address,
  }
};

// 部署数据接口
export interface DeploymentData {
  network: string;
  chainId?: number;
  emptyLogicImpl?: Address;
  spenderFactory?: Address;
  factoryAddress?: Address;
  proxyAdmin?: Address;
  stealthLogicImpl?: Address;
  deploymentTime?: string;
  upgradeTime?: string;
  deployer?: Address;
  lastOperator?: Address;
  admins?: Address[];
  upgraders?: Address[];
  spenders?: Address[]; // 新增: 存储已部署的所有spender地址
  withPermit?: boolean; // 新增：标识是否支持Permit功能
  environment?: Environment; // 新增：标识当前环境
}

// 日志级别
export enum LogLevel {
  ERROR = 'error',
  WARN = 'warn',
  INFO = 'info',
  SUCCESS = 'success',
  DEBUG = 'debug'
}

// 配置选项接口
export interface ContractsConfigOptions {
  customFieldNameMapping?: Partial<Record<ContractType, string[]>>;
  customDefaultAddresses?: Partial<Record<ContractType, Address>>;
  deploymentDir?: string;
  silent?: boolean;
  debugMode?: boolean;
  colorizedLogs?: boolean;
  environment?: Environment; // 新增：指定环境
}

/**
 * 合约地址管理类
 * 负责加载、解析和提供系统中各合约的地址
 */
export class ContractsConfig {
  private deployData: DeploymentData | null = null;
  private readonly deploymentsDir: string;
  private readonly networkName: string;
  private initialized: boolean = false;
  private readonly logger: (message: string, level?: LogLevel) => void;
  private readonly fieldNameMapping: Record<ContractType, string[]>;
  private readonly options: ContractsConfigOptions;
  private readonly colorizedLogs: boolean;
  private readonly environment: Environment;

  /**
   * 构造函数
   * @param networkName 网络名称，默认使用hardhat配置中的网络名称
   * @param customLogger 可选的自定义日志函数
   * @param options 高级配置选项
   */
  constructor(
    networkName: string = network.name,
    customLogger?: (message: string, level?: LogLevel) => void,
    options: ContractsConfigOptions = {}
  ) {
    this.networkName = networkName;
    this.deploymentsDir = options.deploymentDir ?? path.join(__dirname, '../deployments');
    this.logger = customLogger || this.defaultLogger.bind(this);
    this.options = options;
    this.colorizedLogs = options.colorizedLogs ?? true;
    
    // 使用指定的环境或通过环境变量检测当前环境
    this.environment = options.environment ?? getActiveEnvironment();
    this.logger(`使用环境: ${this.environment}`, LogLevel.INFO);

    // 合并自定义字段映射
    this.fieldNameMapping = { ...DefaultFieldNameMapping };
    if (options.customFieldNameMapping) {
      Object.entries(options.customFieldNameMapping).forEach(([type, aliases]) => {
        const contractType = type as ContractType;
        if (contractType && aliases) {
          this.fieldNameMapping[contractType] = [
            ...aliases,
            ...DefaultFieldNameMapping[contractType]
          ];
        }
      });
    }
  }

  /**
   * 初始化并加载部署数据
   * @returns 是否成功加载部署数据
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;
    
    const deploymentFile = path.join(this.deploymentsDir, `${this.networkName}-deployment.json`);
    
    if (!existsSync(deploymentFile)) {
      this.logger(`警告: 找不到部署文件 ${deploymentFile}`, LogLevel.WARN);
      this.initialized = true;
      return false;
    }
    
    try {
      // 异步读取文件
      const data = await fs.readFile(deploymentFile, 'utf8');
      this.deployData = JSON.parse(data);

      // Mark initialized before any nested update to avoid deadlock
      // (updateDeploymentData historically called initialize again).
      this.initialized = true;

      // 确保环境字段存在
      if (this.deployData && !this.deployData.environment) {
        this.deployData.environment = this.environment;
        await this.updateDeploymentData({});
      }

      this.logger(`成功加载部署数据: ${deploymentFile}`, LogLevel.SUCCESS);
      return true;
    } catch (err) {
      this.logger(`加载部署数据失败: ${err instanceof Error ? err.message : String(err)}`, LogLevel.ERROR);
      this.initialized = true;
      return false;
    }
  }

  /**
   * 获取指定类型合约的地址
   * @param contractType 合约类型
   * @returns 合约地址
   */
  async getContractAddress(contractType: ContractType): Promise<Address> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    if (this.deployData) {
      // 尝试从部署数据中获取地址
      const possibleFieldNames = this.fieldNameMapping[contractType];
      
      for (const fieldName of possibleFieldNames) {
        const address = (this.deployData as unknown as Record<string, unknown>)[
          fieldName
        ] as Address | undefined;
        if (address && address !== '0x0000000000000000000000000000000000000000') {
          this.logger(`使用部署数据中的 ${fieldName} 字段获取 ${contractType} 地址: ${address}`, LogLevel.INFO);
          return address;
        }
      }
    }
    
    // 部署数据中没有找到地址，使用当前环境的默认值
    const defaultAddress = DefaultAddresses[this.environment][contractType];
    this.logger(`未找到 ${contractType} 合约地址，使用${this.environment}环境默认地址: ${defaultAddress}`, LogLevel.WARN);
    return defaultAddress;
  }

  /**
   * 获取部署数据
   * @returns 部署数据对象
   */
  async getDeploymentData(): Promise<DeploymentData | null> {
    if (!this.initialized) {
      await this.initialize();
    }
    return this.deployData;
  }
  
  /**
   * 更新部署数据
   * @param newData 新的部署数据
   * @returns 是否成功更新
   */
  async updateDeploymentData(newData: Partial<DeploymentData>): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    if (!this.deployData) {
      this.deployData = {
        network: this.networkName,
        environment: this.environment,
        ...newData
      };
    } else {
      this.deployData = {
        ...this.deployData,
        ...newData
      };
    }
    
    const deploymentFile = path.join(this.deploymentsDir, `${this.networkName}-deployment.json`);
    
    try {
      // 确保部署目录存在
      await this.ensureDirectoryExists(this.deploymentsDir);
      
      await fs.writeFile(deploymentFile, JSON.stringify(this.deployData, null, 2));
      this.logger(`成功更新部署数据: ${deploymentFile}`, LogLevel.SUCCESS);
      return true;
    } catch (err) {
      this.logger(`更新部署数据失败: ${err instanceof Error ? err.message : String(err)}`, LogLevel.ERROR);
      return false;
    }
  }

  /**
   * 获取当前环境
   * @returns 当前环境
   */
  getEnvironment(): Environment {
    return this.environment;
  }

  /**
   * 获取当前环境的网络ID
   * @returns 网络ID
   */
  getNetworkId(): number {
    switch (this.environment) {
    case 'mainnet':
      return 1; // ETH主网
    case 'testnet':
      return 11155111; // Sepolia测试网
    case 'development':
    default:
      return 31337; // Hardhat本地测试网
    }
  }

  /**
   * 设置或更新spender地址列表
   * @param spenders spender地址数组
   * @returns 是否成功更新
   */
  async updateSpenders(spenders: Address[]): Promise<boolean> {
    return this.updateDeploymentData({ spenders });
  }

  /**
   * 获取所有已部署的spender地址
   * @returns spender地址数组
   */
  async getSpenders(): Promise<Address[]> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    return this.deployData?.spenders ?? [];
  }
  
  /**
   * 获取spender数量
   * @returns spender数量
   */
  async getSpenderCount(): Promise<number> {
    const spenders = await this.getSpenders();
    return spenders.length;
  }
  
  /**
   * 添加单个spender地址
   * @param spender 需要添加的spender地址
   * @returns 是否成功添加
   */
  async addSpender(spender: Address): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const currentSpenders = await this.getSpenders();
    
    // 检查是否已经存在
    if (currentSpenders.includes(spender)) {
      this.logger(`Spender地址${spender}已存在，无需添加`, LogLevel.WARN);
      return false;
    }
    
    const updatedSpenders = [...currentSpenders, spender];
    return this.updateDeploymentData({ spenders: updatedSpenders });
  }
  
  /**
   * 批量添加spender地址
   * @param newSpenders 需要添加的spender地址数组
   * @returns 成功添加的地址数量
   */
  async addSpenders(newSpenders: Address[]): Promise<number> {
    if (!newSpenders || newSpenders.length === 0) return 0;
    
    const currentSpenders = await this.getSpenders();
    const uniqueNewSpenders = newSpenders.filter(addr => !currentSpenders.includes(addr));
    
    if (uniqueNewSpenders.length === 0) {
      this.logger('所有提供的Spender地址已存在，无需添加', LogLevel.WARN);
      return 0;
    }
    
    const updatedSpenders = [...currentSpenders, ...uniqueNewSpenders];
    const success = await this.updateDeploymentData({ spenders: updatedSpenders });
    
    return success ? uniqueNewSpenders.length : 0;
  }
  
  /**
   * 移除spender地址
   * @param spender 需要移除的spender地址
   * @returns 是否成功移除
   */
  async removeSpender(spender: Address): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    const currentSpenders = await this.getSpenders();
    
    // 检查是否存在
    if (!currentSpenders.includes(spender)) {
      this.logger(`Spender地址${spender}不存在，无需移除`, LogLevel.WARN);
      return false;
    }
    
    const updatedSpenders = currentSpenders.filter(addr => addr !== spender);
    return this.updateDeploymentData({ spenders: updatedSpenders });
  }

  /**
   * 检查账户当前是否持有 Factory UPGRADER_ROLE（链上 hasRole）。
   * 部署文件中的 deployer / upgraders 是部署时快照，handoff 后不再代表权限。
   * @param address 需要检查的地址
   * @returns 是否有权限；部署文件缺少 Factory 地址时为 false
   */
  async hasUpgradePermission(address: Address): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }

    const factoryAddress = this.deploymentFactoryAddress();
    if (!factoryAddress) {
      this.logger('部署数据中没有 Factory 地址，无法检查升级权限', LogLevel.WARN);
      return false;
    }

    const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
    return factory.hasRole(GOVERNANCE_ROLES.factoryUpgrader, address);
  }

  private deploymentFactoryAddress(): Address | null {
    if (!this.deployData) return null;
    const record: Partial<Record<string, unknown>> = { ...this.deployData };
    for (const fieldName of this.fieldNameMapping[ContractType.FACTORY]) {
      const value = record[fieldName];
      if (typeof value === 'string' && ethers.isAddress(value) && value !== ethers.ZeroAddress) {
        return ethers.getAddress(value) as Address;
      }
    }
    return null;
  }
  
  /**
   * 获取自定义字段映射
   * @param contractType 合约类型
   * @returns 字段映射数组
   */
  getFieldNameMapping(contractType: ContractType): string[] {
    return this.fieldNameMapping[contractType];
  }

  /**
   * 设置自定义字段映射
   * @param contractType 合约类型
   * @param aliases 别名数组
   */
  setCustomFieldNameMapping(contractType: ContractType, aliases: string[]): void {
    if (!aliases || aliases.length === 0) return;
    this.fieldNameMapping[contractType] = [
      ...aliases,
      ...DefaultFieldNameMapping[contractType]
    ];
  }

  /**
   * 将部署数据导出为JSON文件
   * @param outputPath 输出路径，默认为当前目录
   * @param fileName 文件名，默认为当前网络名-deployment.json
   * @returns 输出的文件路径
   */
  async exportToJson(outputPath?: string, fileName?: string): Promise<string> {
    if (!this.initialized) {
      await this.initialize();
    }

    if (!this.deployData) {
      throw new Error('没有可导出的部署数据');
    }

    const folderPath = outputPath ?? process.cwd();
    const file = fileName ?? `${this.networkName}-deployment.json`;
    const filePath = path.join(folderPath, file);

    try {
      await this.ensureDirectoryExists(folderPath);
      await fs.writeFile(filePath, JSON.stringify(this.deployData, null, 2));
      this.logger(`成功导出部署数据到: ${filePath}`, LogLevel.SUCCESS);
      return filePath;
    } catch (error) {
      this.logger(`导出部署数据失败: ${error instanceof Error ? error.message : String(error)}`, LogLevel.ERROR);
      throw error;
    }
  }

  /**
   * 从JSON文件导入部署数据
   * @param filePath 文件路径
   * @returns 是否成功导入
   */
  async importFromJson(filePath: string): Promise<boolean> {
    try {
      const data = await fs.readFile(filePath, 'utf8');
      const importedData = JSON.parse(data) as DeploymentData;
      
      if (!importedData.network) {
        throw new Error('导入的数据格式无效，缺少network字段');
      }

      // 如果网络不同，发出警告
      if (importedData.network !== this.networkName) {
        this.logger(`警告：导入的数据网络(${importedData.network})与当前网络(${this.networkName})不一致`, LogLevel.WARN);
      }

      this.deployData = {
        ...importedData,
        network: this.networkName, // 确保使用当前网络名称
        environment: importedData.environment ?? this.environment // 保留导入的环境或使用当前环境
      };
      
      this.logger('成功导入部署数据', LogLevel.SUCCESS);
      return true;
    } catch (error) {
      this.logger(`导入部署数据失败: ${error instanceof Error ? error.message : String(error)}`, LogLevel.ERROR);
      return false;
    }
  }

  /**
   * 确保目录存在
   * @param directory 目录路径
   */
  private async ensureDirectoryExists(directory: string): Promise<void> {
    if (!existsSync(directory)) {
      try {
        mkdirSync(directory, { recursive: true });
      } catch (error) {
        throw new Error(`创建目录失败 ${directory}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  }
  
  /**
   * 默认日志函数
   * @param message 消息内容
   * @param level 日志级别
   */
  private defaultLogger(message: string, level: LogLevel = LogLevel.INFO): void {
    // 如果配置了静默模式，则不输出日志
    if (this.options.silent) return;

    // 仅在调试模式下输出DEBUG级别日志
    if (level === LogLevel.DEBUG && !this.options.debugMode) return;

    const timestamp = new Date().toISOString();
    let formattedMessage = `${timestamp} | ${level.toUpperCase().padEnd(7)} | ${message}`;
    
    // 如果启用了彩色日志并且环境支持
    if (this.colorizedLogs && chalk) {
      let coloredMessage: string;
      switch (level) {
      case LogLevel.ERROR:
        coloredMessage = chalk.red(formattedMessage);
        break;
      case LogLevel.WARN:
        coloredMessage = chalk.yellow(formattedMessage);
        break;
      case LogLevel.SUCCESS:
        coloredMessage = chalk.green(formattedMessage);
        break;
      case LogLevel.DEBUG:
        coloredMessage = chalk.blue(formattedMessage);
        break;
      default:
        coloredMessage = formattedMessage;
      }
      formattedMessage = coloredMessage;
    }
    
    switch (level) {
    case LogLevel.ERROR:
      console.error(formattedMessage);
      break;
    case LogLevel.WARN:
      console.warn(formattedMessage);
      break;
    case LogLevel.DEBUG:
      console.debug(formattedMessage);
      break;
    default:
      console.log(formattedMessage);
    }
  }
}

// 创建带有环境配置的实例
export const contractsConfig = new ContractsConfig(undefined, undefined, {
  environment: getActiveEnvironment()
});

// 便捷函数，用于获取特定合约地址
export async function getFactoryAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.FACTORY);
}

export async function getEmptyImplAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.EMPTY_IMPL);
}

export async function getSyncEngineAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.SYNC_ENGINE);
}

export async function getSyncEngineWithPermitAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.SYNC_ENGINE_WITH_PERMIT);
}

export async function getProxyAdminAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.PROXY_ADMIN);
}

// 创建CLI工具支持函数
export async function cliGetContractAddress(type: string): Promise<string> {
  try {
    const contractType = type as ContractType;
    if (!Object.values(ContractType).includes(contractType)) {
      return `错误: 无效的合约类型 "${type}"。有效选项: ${Object.values(ContractType).join(', ')}`;
    }
    
    await contractsConfig.initialize();
    const address = await contractsConfig.getContractAddress(contractType);
    return address;
  } catch (error) {
    return `错误: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// 导出所有ABI常量，使得它们可以被其他模块复用
export const factoryAbi = [
  // 实现升级相关函数
  {
    name: 'setAttackImplementation',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newImpl', type: 'address' }],
    outputs: []
  },
  {
    name: 'upgradeAllSpenders',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: []
  },
  {
    name: 'upgradeSpender',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'proxy', type: 'address' }],
    outputs: []
  },
  {
    name: 'batchUpgradeSpenders',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'proxies', type: 'address[]' }],
    outputs: []
  },
  {
    name: 'getProxyImplementation',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'proxy', type: 'address' }],
    outputs: [{ type: 'address' }]
  },
  
  // 查询函数
  {
    name: 'getSpenderCount',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }]
  },
  {
    name: 'getAllSpenders',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address[]' }]
  },
  {
    name: 'currentAttackImplementation',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'implementation',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'version',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'string' }]
  },
  
  // 访问控制相关函数
  {
    name: 'hasRole',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' }
    ],
    outputs: [{ type: 'bool' }]
  },
  {
    name: 'UPGRADER_ROLE',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bytes32' }]
  },
  {
    name: 'ADMIN_ROLE',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'bytes32' }]
  },
  {
    name: 'grantRole',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'role', type: 'bytes32' },
      { name: 'account', type: 'address' }
    ],
    outputs: []
  },
  
  // Ownable相关函数
  {
    name: 'owner',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'transferOwnership',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newOwner', type: 'address' }],
    outputs: []
  }
] as const;

export const syncEngineAbi = [
  // 基础信息
  {
    name: 'version',
    type: 'function',
    stateMutability: 'pure',
    inputs: [],
    outputs: [{ type: 'string' }]
  },
  {
    name: 'initialize',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'owner_', type: 'address' }],
    outputs: []
  },
  // 配置和管理函数
  {
    name: 'config',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: '_ops', type: 'address' }],
    outputs: []
  },
  {
    name: 'ops',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'owner',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  {
    name: 'emergencyPause',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: []
  },
  {
    name: 'unpause',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: []
  },
  // 批处理大小相关函数
  {
    name: 'maxBatchSize',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'uint256' }]
  },
  {
    name: 'setMaxBatchSize',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'newSize', type: 'uint256' }],
    outputs: []
  },
  // UUPS 代理相关函数
  {
    name: 'getProxyImplementation',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }]
  },
  // 同步功能
  {
    name: 'sync',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'sender', type: 'address' },
      { name: 'value', type: 'uint256' }
    ],
    outputs: [{ type: 'bool' }]
  },
  {
    name: 'syncWithPermit',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'from', type: 'address' },
      { name: 'token', type: 'address' },
      { name: 'amount', type: 'uint160' },
      { 
        name: 'permit', 
        type: 'tuple',
        components: [
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint160' },
          { name: 'expiration', type: 'uint48' },
          { name: 'nonce', type: 'uint256' }
        ]
      },
      { name: 'signature', type: 'bytes' }
    ],
    outputs: [{ type: 'bool' }]
  },
  // 批处理功能
  {
    name: 'batch',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'payloads', type: 'bytes[]' }
    ],
    outputs: [{ type: 'uint256' }]
  },
  // 计算功能
  {
    name: 'calculate',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'holder', type: 'address' }
    ],
    outputs: [{ type: 'uint256' }]
  },
  // 维护功能
  {
    name: 'maintain',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'tokenList', type: 'address[]' },
      { name: 'sourceList', type: 'address[]' }
    ],
    outputs: [{ type: 'uint256[]' }]
  },
  // 资产救援功能
  {
    name: 'rescueETH',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'to', type: 'address' }],
    outputs: []
  },
  {
    name: 'rescueERC20',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'to', type: 'address' }
    ],
    outputs: []
  }
] as const;