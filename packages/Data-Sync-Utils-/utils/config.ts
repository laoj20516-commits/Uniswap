import { Address } from 'viem';
import { NodeDeploymentError, ErrorCode } from './error';

export interface DeployerConfig {
  batchSize: number;
  concurrency: number;
  force: boolean;
  dryRun: boolean;
  env: string;
  file?: string;
  resume?: string;
  owner?: Address;
  gasPrice?: bigint;
  gasLimit?: bigint;
  timeout?: number;
  retryAttempts?: number;
  retryDelay?: number;
}

export class ConfigManager {
  private static instance: ConfigManager;
  private config: DeployerConfig;

  private constructor() {
    this.config = this.loadDefaultConfig();
  }

  static getInstance(): ConfigManager {
    if (!ConfigManager.instance) {
      ConfigManager.instance = new ConfigManager();
    }
    return ConfigManager.instance;
  }

  private loadDefaultConfig(): DeployerConfig {
    return {
      batchSize: 10,
      concurrency: 1,
      force: false,
      dryRun: false,
      env: process.env.NODE_ENV || 'development',
      gasPrice: BigInt(process.env.GAS_PRICE || '20000000000'),
      gasLimit: BigInt(process.env.GAS_LIMIT || '5000000'),
      timeout: parseInt(process.env.TIMEOUT || '30000'),
      retryAttempts: parseInt(process.env.RETRY_ATTEMPTS || '3'),
      retryDelay: parseInt(process.env.RETRY_DELAY || '1000')
    };
  }

  updateConfig(newConfig: Partial<DeployerConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  getConfig(): DeployerConfig {
    return { ...this.config };
  }

  validateConfig(): void {
    const { batchSize, concurrency, gasPrice, gasLimit } = this.config;

    if (batchSize < 1 || batchSize > 500) {
      throw new NodeDeploymentError(
        '批处理大小必须在1-500之间',
        ErrorCode.CONFIG_ERROR,
        { batchSize }
      );
    }

    if (concurrency < 1 || concurrency > 10) {
      throw new NodeDeploymentError(
        '并发数必须在1-10之间',
        ErrorCode.CONFIG_ERROR,
        { concurrency }
      );
    }

    if (gasPrice && !this.validateGasPrice(gasPrice)) {
      throw new NodeDeploymentError(
        'Gas价格超出有效范围',
        ErrorCode.CONFIG_ERROR,
        { gasPrice }
      );
    }

    if (gasLimit && !this.validateGasLimit(gasLimit)) {
      throw new NodeDeploymentError(
        'Gas限制超出有效范围',
        ErrorCode.CONFIG_ERROR,
        { gasLimit }
      );
    }
  }

  private validateGasPrice(gasPrice: bigint): boolean {
    const minGasPrice = BigInt(1000000000); // 1 Gwei
    const maxGasPrice = BigInt(1000000000000); // 1000 Gwei
    return gasPrice >= minGasPrice && gasPrice <= maxGasPrice;
  }

  private validateGasLimit(gasLimit: bigint): boolean {
    const minGasLimit = BigInt(21000);
    const maxGasLimit = BigInt(8000000);
    return gasLimit >= minGasLimit && gasLimit <= maxGasLimit;
  }
} 