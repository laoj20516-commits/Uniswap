import { run, network } from 'hardhat';
import { getAddress, isAddress, zeroAddress, type Address } from 'viem';
import fs from 'fs';
import path from 'path';
import { contractsConfig, ContractType } from './contracts-config';

const DEBUG = process.env.DEBUG === 'true';
const VERBOSE = process.env.VERBOSE === 'true';
const LOG_PATH =
  process.env.VERIFY_LOG_PATH ?? path.join(process.cwd(), 'logs/verify.log');

function ensureLogDir(): void {
  const dir = path.dirname(LOG_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function log(message: string, level = 'info'): void {
  try {
    ensureLogDir();
    fs.appendFileSync(LOG_PATH, `${new Date().toISOString()}|${level}|${message}\n`);
  } catch (err) {
    console.warn('Failed to write verify log:', err);
  }
  if (level === 'error') {
    console.error(message);
  } else if (level === 'success') {
    console.log(`\x1b[32m${message}\x1b[0m`);
  } else if (DEBUG || VERBOSE) {
    console.log(message);
  } else {
    console.log(message);
  }
}

function normalizeOptionalAddress(raw: unknown): Address | null {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  if (!isAddress(value, { strict: false })) return null;
  return getAddress(value);
}

async function verifyContract(
  address: Address,
  contractName: string,
  constructorArguments: unknown[] = [],
  maxRetries = 2,
): Promise<boolean> {
  const contractMap: Record<string, string> = {
    基础模块: 'contracts/logic/EmptyLogic.sol:EmptyLogic',
    同步引擎: 'contracts/logic/SyncEngineV2.sol:SyncEngineV2',
    节点工厂: 'contracts/factory/SyncNodeFactory.sol:SyncNodeFactory',
    数据节点: 'contracts/proxy/DataNode.sol:DataNode',
  };
  const contractPath = contractMap[contractName];
  let attempt = 0;

  while (attempt <= maxRetries) {
    try {
      log(`验证 ${contractName}: ${address}`);
      await run('verify:verify', {
        address,
        constructorArguments,
        ...(contractPath ? { contract: contractPath } : {}),
      });
      log(`${contractName} 验证成功`, 'success');
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/already verified/i.test(message)) {
        log(`${contractName} 已验证`, 'success');
        return true;
      }
      attempt += 1;
      if (attempt > maxRetries) {
        log(`${contractName} 验证失败: ${message}`, 'error');
        return false;
      }
      log(`${contractName} 验证失败，准备重试 ${attempt}/${maxRetries}: ${message}`, 'warn');
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
  return false;
}

async function resolvePermit2(): Promise<Address | null> {
  const envValue = process.env.PERMIT2_ADDRESS?.replace(/['"]/g, '').trim();
  if (envValue && isAddress(envValue, { strict: false })) {
    return getAddress(envValue);
  }
  try {
    const configured = await contractsConfig.getContractAddress(ContractType.PERMIT2);
    if (configured.toLowerCase() === zeroAddress.toLowerCase()) {
      return null;
    }
    return configured;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  ensureLogDir();
  fs.writeFileSync(
    LOG_PATH,
    `--- ${network.name} 验证开始于 ${new Date().toISOString()} ---\n`,
  );

  await contractsConfig.initialize();
  log(`开始合约验证: ${network.name}`);

  const deployData = await contractsConfig.getDeploymentData();
  if (!deployData) {
    throw new Error('无法加载 deployment JSON');
  }

  const emptyLogicImpl = await contractsConfig.getContractAddress(ContractType.EMPTY_IMPL);
  const factoryAddress = await contractsConfig.getContractAddress(ContractType.FACTORY);
  const syncEngineAddress = await contractsConfig.getContractAddress(ContractType.SYNC_ENGINE);

  const governance =
    normalizeOptionalAddress(deployData.governance) ??
    normalizeOptionalAddress(deployData.admins?.[0]) ??
    normalizeOptionalAddress(deployData.deployer);

  if (!governance) {
    throw new Error('无法确定 SyncNodeFactory constructor initialOwner / governance');
  }

  log(`Factory governance constructor arg: ${governance}`);

  await verifyContract(emptyLogicImpl, '基础模块', []);
  await verifyContract(factoryAddress, '节点工厂', [emptyLogicImpl, governance]);

  if (syncEngineAddress && syncEngineAddress.toLowerCase() !== zeroAddress.toLowerCase()) {
    const permit2 = await resolvePermit2();
    if (!permit2) {
      throw new Error(
        'SyncEngineV2 已部署，但无法找到构造参数 Permit2。请写入 deployment JSON 或设置 PERMIT2_ADDRESS。',
      );
    }
    log(`SyncEngineV2 Permit2 constructor arg: ${permit2}`);
    await verifyContract(syncEngineAddress, '同步引擎', [permit2]);
  } else {
    log('SyncEngineV2 尚未部署，跳过实现验证', 'warn');
  }

  log('合约验证流程完成', 'success');
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    log(`验证失败: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exit(1);
  });
