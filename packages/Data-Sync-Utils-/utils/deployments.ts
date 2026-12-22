import * as fs from 'fs';
import * as path from 'path';
import { getLogger } from './logger';

const logger = getLogger('deployments');

export interface Deployments {
  network: string;
  chainId: number;
  emptyLogicImpl: string;
  spenderFactory: string;
  deploymentTime: string;
  deployer: string;
  admins: string[];
  upgraders: string[];
  environment: string;
  timestamp: number;
  spenders: string[];
  permit2Mock?: string;
  /** Permit2 address (official or mock); scripts often read deployments.permit2 */
  permit2?: string;
  implementation?: string;
  upgradeTime?: string;
  lastUpgradeTime?: string;
  batchSize?: number;
  [key: string]: unknown;
}

export interface Permit2DeploymentRecord {
  permit2Address: string;
  chainId: number;
  deployedAt?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function requireString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Deployment field "${label}" must be a string`);
  }
  return value;
}

function requireNumber(value: unknown, label: string): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
    return Number(value);
  }
  throw new Error(`Deployment field "${label}" must be a number`);
}

/**
 * Runtime validation for deployment JSON (avoids broad `as` assertions).
 */
export function parseDeploymentsJson(value: unknown): Deployments {
  if (!isRecord(value)) {
    throw new Error('Deployment JSON must be an object');
  }

  const spenders = value.spenders === undefined ? [] : value.spenders;
  if (!isStringArray(spenders)) {
    throw new Error('Deployment field "spenders" must be a string array');
  }

  const admins = value.admins === undefined ? [] : value.admins;
  const upgraders = value.upgraders === undefined ? [] : value.upgraders;
  if (!isStringArray(admins)) {
    throw new Error('Deployment field "admins" must be a string array');
  }
  if (!isStringArray(upgraders)) {
    throw new Error('Deployment field "upgraders" must be a string array');
  }

  return {
    ...value,
    network: typeof value.network === 'string' ? value.network : 'unknown',
    chainId: value.chainId === undefined ? 0 : requireNumber(value.chainId, 'chainId'),
    emptyLogicImpl: typeof value.emptyLogicImpl === 'string' ? value.emptyLogicImpl : '',
    spenderFactory: typeof value.spenderFactory === 'string' ? value.spenderFactory : '',
    deploymentTime:
      typeof value.deploymentTime === 'string'
        ? value.deploymentTime
        : new Date().toISOString(),
    deployer: typeof value.deployer === 'string' ? value.deployer : '',
    admins,
    upgraders,
    environment: typeof value.environment === 'string' ? value.environment : 'development',
    timestamp:
      value.timestamp === undefined
        ? Math.floor(Date.now() / 1000)
        : requireNumber(value.timestamp, 'timestamp'),
    spenders,
    permit2Mock: optionalString(value.permit2Mock),
    permit2: optionalString(value.permit2),
    implementation: optionalString(value.implementation),
    upgradeTime: optionalString(value.upgradeTime),
    lastUpgradeTime: optionalString(value.lastUpgradeTime),
    batchSize:
      value.batchSize === undefined ? undefined : requireNumber(value.batchSize, 'batchSize'),
  };
}

export function parsePermit2DeploymentJson(value: unknown): Permit2DeploymentRecord {
  if (!isRecord(value)) {
    throw new Error('Permit2 deployment JSON must be an object');
  }
  return {
    permit2Address: requireString(value.permit2Address, 'permit2Address'),
    chainId: requireNumber(value.chainId, 'chainId'),
    deployedAt: optionalString(value.deployedAt),
  };
}

export function readDeploymentsFile(filePath: string): Deployments {
  const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return parseDeploymentsJson(raw);
}

/**
 * 加载部署数据
 * @returns 部署数据对象
 */
export function loadDeployments(): Deployments {
  try {
    const deploymentPath = path.join(process.cwd(), 'deployments', 'localhost-deployment.json');
    if (!fs.existsSync(deploymentPath)) {
      logger.warn(`部署信息文件不存在: ${deploymentPath}`);
      return {
        network: 'localhost',
        chainId: 31337,
        emptyLogicImpl: '',
        spenderFactory: '',
        deploymentTime: new Date().toISOString(),
        deployer: '',
        admins: [],
        upgraders: [],
        environment: 'development',
        timestamp: Math.floor(Date.now() / 1000),
        spenders: []
      };
    }

    const deploymentData = readDeploymentsFile(deploymentPath);
    logger.info(`成功加载部署信息: ${deploymentPath}`);
    return deploymentData;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`无法读取部署信息: ${message}`);
    throw error;
  }
}

/**
 * 保存部署数据
 * @param deployments 部署数据对象
 */
export function saveDeployments(deployments: Deployments): void {
  try {
    const deploymentDir = path.join(process.cwd(), 'deployments');
    if (!fs.existsSync(deploymentDir)) {
      fs.mkdirSync(deploymentDir, { recursive: true });
    }

    const deploymentPath = path.join(deploymentDir, 'localhost-deployment.json');
    fs.writeFileSync(deploymentPath, JSON.stringify(deployments, null, 2));
    logger.info(`成功保存部署信息: ${deploymentPath}`);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(`无法保存部署信息: ${message}`);
    throw error;
  }
}

// Versioned, chain-isolated production manifest API. Legacy callers above are
// retained temporarily for localhost migration only.
export * from './deployments/index';
