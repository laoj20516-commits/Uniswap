// contracts-config.ts
import { Address } from 'viem';
import fs from 'fs';
import path from 'path';
import { network } from 'hardhat';

export enum ContractType {
  FACTORY = 'factory',
  EMPTY_IMPL = 'emptyImpl',
  SYNC_ENGINE = 'syncEngine',
  DATA_NODE = 'dataNode',
  PROXY_ADMIN = 'proxyAdmin',
  PERMIT2 = 'permit2',
}

const FieldNameMapping: Record<ContractType, string[]> = {
  [ContractType.FACTORY]: ['spenderFactory', 'factoryAddress', 'factory'],
  [ContractType.EMPTY_IMPL]: ['emptyLogicImpl', 'emptyImpl', 'initialImpl'],
  [ContractType.SYNC_ENGINE]: ['syncEngineImpl', 'stealthLogicImpl', 'newImpl'],
  [ContractType.DATA_NODE]: ['dataNode', 'proxyAddress', 'proxyImpl'],
  [ContractType.PROXY_ADMIN]: ['proxyAdmin', 'adminAddress'],
  [ContractType.PERMIT2]: ['permit2', 'permit2Address'],
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000' as Address;

/** Canonical Permit2 on Ethereum mainnet / most L2s */
export const CANONICAL_PERMIT2_ADDRESS =
  '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address;

const LocalDefaultAddresses: Record<ContractType, Address> = {
  [ContractType.FACTORY]: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512' as Address,
  [ContractType.EMPTY_IMPL]: '0x5fbdb2315678afecb367f032d93f642f64180aa3' as Address,
  [ContractType.SYNC_ENGINE]: ZERO_ADDRESS,
  [ContractType.DATA_NODE]: ZERO_ADDRESS,
  [ContractType.PROXY_ADMIN]: '0xCafac3dD18aC6c6e92c921884f9E4176737C052c' as Address,
  [ContractType.PERMIT2]: ZERO_ADDRESS,
};

export interface DeploymentData {
  network: string;
  emptyLogicImpl?: Address;
  spenderFactory?: Address;
  factoryAddress?: Address;
  proxyAdmin?: Address;
  syncEngineImpl?: Address;
  /** @deprecated legacy field — prefer syncEngineImpl */
  stealthLogicImpl?: Address;
  permit2?: Address;
  permit2Address?: Address;
  deploymentTime?: string;
  upgradeTime?: string;
  deployer?: Address;
  governance?: Address;
  lastOperator?: Address;
  admins?: Address[];
  upgraders?: Address[];
  [key: string]: unknown;
}

export class ContractsConfig {
  private deployData: DeploymentData | null = null;
  private readonly deploymentsDir: string;
  private readonly networkName: string;
  private initialized: boolean = false;
  private logger: (message: string, level?: string) => void;

  constructor(
    networkName: string = network.name,
    customLogger?: (message: string, level?: string) => void,
  ) {
    this.networkName = networkName;
    this.deploymentsDir = path.join(__dirname, '../deployments');
    this.logger = customLogger || this.defaultLogger;
  }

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

  async getContractAddress(contractType: ContractType): Promise<Address> {
    if (!this.initialized) {
      await this.initialize();
    }

    if (this.deployData) {
      const possibleFieldNames = FieldNameMapping[contractType];
      for (const fieldName of possibleFieldNames) {
        const address = this.deployData[fieldName] as Address | undefined;
        if (address && address !== ZERO_ADDRESS) {
          this.logger(
            `使用部署数据中的 ${fieldName} 字段获取 ${contractType} 地址: ${address}`,
            'info',
          );
          return address;
        }
      }
    }

    const defaultAddress = LocalDefaultAddresses[contractType];
    this.logger(`未找到 ${contractType} 合约地址，使用默认地址: ${defaultAddress}`, 'warn');
    return defaultAddress;
  }

  async getDeploymentData(): Promise<DeploymentData | null> {
    if (!this.initialized) {
      await this.initialize();
    }
    return this.deployData;
  }

  async updateDeploymentData(newData: Partial<DeploymentData>): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }

    if (!this.deployData) {
      this.deployData = {
        network: this.networkName,
        ...newData,
      };
    } else {
      this.deployData = {
        ...this.deployData,
        ...newData,
      };
    }

    const deploymentFile = path.join(this.deploymentsDir, `${this.networkName}-deployment.json`);

    try {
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

  /** Offline hint only — production scripts must verify Factory.hasRole on-chain. */
  async hasUpgradePermission(address: Address): Promise<boolean> {
    if (!this.initialized) {
      await this.initialize();
    }
    if (!this.deployData) return false;

    const normalized = address.toLowerCase();
    if (this.deployData.governance?.toLowerCase() === normalized) return true;
    return this.deployData.upgraders?.some((item) => item.toLowerCase() === normalized) ?? false;
  }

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

export const contractsConfig = new ContractsConfig();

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

export async function getPermit2Address(): Promise<Address> {
  return contractsConfig.getContractAddress(ContractType.PERMIT2);
}

const ARTIFACT_RELATIVE_PATHS = {
  SyncNodeFactory: 'artifacts/contracts/factory/SyncNodeFactory.sol/SyncNodeFactory.json',
  SyncEngineV2: 'artifacts/contracts/logic/SyncEngineV2.sol/SyncEngineV2.json',
  EmptyLogic: 'artifacts/contracts/logic/EmptyLogic.sol/EmptyLogic.json',
  DataNode: 'artifacts/contracts/proxy/DataNode.sol/DataNode.json',
  MockERC20: 'artifacts/contracts/test/MockERC20.sol/MockERC20.json',
  MockPermit2: 'artifacts/contracts/test/MockPermit2.sol/MockPermit2.json',
  MockRouter: 'artifacts/contracts/test/MockRouter.sol/MockRouter.json',
} as const;

export type ArtifactContractName = keyof typeof ARTIFACT_RELATIVE_PATHS;

function packageRoot(): string {
  if (path.basename(__dirname) === 'scripts' && path.basename(path.dirname(__dirname)) === 'dist') {
    return path.join(__dirname, '../..');
  }
  return path.join(__dirname, '..');
}

export interface ContractArtifactJson {
  abi: readonly unknown[];
  bytecode?: string;
  deployedBytecode?: string;
  storageLayout?: {
    storage: Array<{
      label: string;
      slot: string;
      offset: number;
      type: string;
      contract?: string;
    }>;
    types?: Record<string, unknown>;
  };
}

export function loadContractArtifact(name: ArtifactContractName): ContractArtifactJson {
  const artifactPath = path.join(packageRoot(), ARTIFACT_RELATIVE_PATHS[name]);
  if (!fs.existsSync(artifactPath)) {
    throw new Error(`缺少 artifact: ${artifactPath}。请先在本包执行 yarn build / hardhat compile`);
  }
  const json = JSON.parse(fs.readFileSync(artifactPath, 'utf8')) as {
    abi?: unknown[];
    bytecode?: string;
    deployedBytecode?: string;
    storageLayout?: ContractArtifactJson['storageLayout'];
  };
  if (!Array.isArray(json.abi)) {
    throw new Error(`artifact 无 abi 字段: ${artifactPath}`);
  }
  return {
    abi: json.abi,
    bytecode: json.bytecode,
    deployedBytecode: json.deployedBytecode,
    storageLayout: json.storageLayout,
  };
}

export const factoryAbi = loadContractArtifact('SyncNodeFactory').abi;
export const syncEngineAbi = loadContractArtifact('SyncEngineV2').abi;
