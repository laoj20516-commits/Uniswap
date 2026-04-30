// contracts-config.ts
// 合约地址配置与管理工具
import { Address } from 'viem';
import fs from 'fs';
import path from 'path';
import { network } from 'hardhat';

// 合约类型定义
export enum ContractType {
  FACTORY = 'factory',
  EMPTY_IMPL = 'emptyImpl',
  SYNC_ENGINE = 'syncEngine',
  DATA_NODE = 'dataNode',
  PROXY_ADMIN = 'proxyAdmin'
}

// 字段名映射配置 - 用于适配不同命名风格的部署数据
const FieldNameMapping: Record<ContractType, string[]> = {
  [ContractType.FACTORY]: ['spenderFactory', 'factoryAddress', 'factory'],
  [ContractType.EMPTY_IMPL]: ['emptyLogicImpl', 'emptyImpl', 'initialImpl'],
  [ContractType.SYNC_ENGINE]: ['stealthLogicImpl', 'syncEngineImpl', 'newImpl'],
  [ContractType.DATA_NODE]: ['dataNode', 'proxyAddress', 'proxyImpl'],
  [ContractType.PROXY_ADMIN]: ['proxyAdmin', 'adminAddress']
};

// 默认合约地址 - 本地网络的默认值
const LocalDefaultAddresses: Record<ContractType, Address> = {
  [ContractType.FACTORY]: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512' as Address,
  [ContractType.EMPTY_IMPL]: '0x5fbdb2315678afecb367f032d93f642f64180aa3' as Address,
  [ContractType.SYNC_ENGINE]: '0x0000000000000000000000000000000000000000' as Address,
  [ContractType.DATA_NODE]: '0x0000000000000000000000000000000000000000' as Address,
  [ContractType.PROXY_ADMIN]: '0xCafac3dD18aC6c6e92c921884f9E4176737C052c' as Address,
};

// 部署数据接口
export interface DeploymentData {
  network: string;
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
  [key: string]: unknown;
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
  private logger: (message: string, level?: string) => void;

  /**
   * 构造函数
   * @param networkName 网络名称，默认使用hardhat配置中的网络名称
   * @param customLogger 可选的自定义日志函数
   */
  constructor(
    networkName: string = network.name,
    customLogger?: (message: string, level?: string) => void
  ) {
    this.networkName = networkName;
    this.deploymentsDir = path.join(__dirname, '../deployments');
    this.logger = customLogger || this.defaultLogger;
  }

  /**
   * 初始化并加载部署数据
   * @returns 是否成功加载部署数据
   */
  async initialize(): Promise<boolean> {
    if (this.initialized) return true;
    
    const deploymentFile = path.join(this.deploymentsDir, `${this.networkName}-deployment.json`);
    
    if (!fs.existsSync(deploymentFile)) {
      this.logger(`警告: 找不到部署文件 ${deploymentFile}`, 'warn');
      this.initialized = true;
      return false;
    }
    
    try {
      this.deployData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8'));
      this.initialized = true;
      this.logger(`成功加载部署数据: ${deploymentFile}`, 'info');
      return true;
    } catch (err) {
      this.logger(`加载部署数据失败: ${err instanceof Error ? err.message : String(err)}`, 'error');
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
      const possibleFieldNames = FieldNameMapping[contractType];
      
      for (const fieldName of possibleFieldNames) {
        const address = this.deployData[fieldName] as Address | undefined;
        if (address && address !== '0x0000000000000000000000000000000000000000') {
          this.logger(`使用部署数据中的 ${fieldName} 字段获取 ${contractType} 地址: ${address}`, 'info');
          return address;
        }
      }
    }
    
    // 部署数据中没有找到地址，使用默认值
    const defaultAddress = LocalDefaultAddresses[contractType];
    this.logger(`未找到 ${contractType} 合约地址，使用默认地址: ${defaultAddress}`, 'warn');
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
  async updateDeploymentData(_p0: { network: string; emptyLogicImpl: `0x${string}`; spenderFactory: `0x${string}`; proxyAdmin: unknown; deploymentTime: string; deployer: `0x${string}`; admins: number; $: unknown; }, newData: Partial<DeploymentData>): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    if (!this.deployData) {
      this.deployData = {
        network: this.networkName,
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
      if (!fs.existsSync(this.deploymentsDir)) {
        fs.mkdirSync(this.deploymentsDir, { recursive: true });
      }
      
      fs.writeFileSync(deploymentFile, JSON.stringify(this.deployData, null, 2));
      this.logger(`成功更新部署数据: ${deploymentFile}`, 'success');
      return true;
    } catch (err) {
      this.logger(`更新部署数据失败: ${err instanceof Error ? err.message : String(err)}`, 'error');
      return false;
    }
  }
  
  /**
   * 检查操作账户是否有升级权限
   * @param address 需要检查的地址
   * @returns 是否有权限
   */
  async hasUpgradePermission(address: Address): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    
    if (!this.deployData) return false;
    
    const isDeployer = this.deployData.deployer === address;
    const isUpgrader = this.deployData.upgraders?.includes(address) || false;
    
    return isDeployer || isUpgrader;
  }
  
  /**
   * 默认日志函数
   * @param message 消息内容
   * @param level 日志级别
   */
  private defaultLogger(message: string, level: string = 'info'): void {
    const timestamp = new Date().toISOString();
    
    if (level === 'error') {
      console.error(`${timestamp} | ERROR | ${message}`);
    } else if (level === 'warn') {
      console.warn(`${timestamp} | WARN  | ${message}`);
    } else if (level === 'success') {
      console.log(`${timestamp} | SUCCESS | ${message}`);
    } else {
      console.log(`${timestamp} | INFO  | ${message}`);
    }
  }
}

// 导出单例实例以便在多个模块中共享
export const contractsConfig = new ContractsConfig();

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

export async function getProxyAdminAddress(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.PROXY_ADMIN);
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
  {
    name: 'version',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'string' }]
  },
  {
    name: 'initialize',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'owner_', type: 'address' }],
    outputs: []
  }
] as const;