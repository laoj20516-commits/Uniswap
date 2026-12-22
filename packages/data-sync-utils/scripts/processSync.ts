import {
  Address,
  encodeAbiParameters,
  getAddress,
  isAddress,
  zeroAddress,
} from 'viem';
import { network } from 'hardhat';
import * as hre from 'hardhat';
import fs from 'fs';
import path from 'path';

function log(message: string, level: string = 'info') {
  const entry = `${new Date().toISOString()}|${level}|${message}`;
  if (level === 'error') {
    console.error(entry);
  } else {
    console.log(entry);
  }
  const logPath = process.env.LOG_PATH;
  if (logPath) {
    try {
      fs.appendFileSync(logPath, `${entry}\n`);
    } catch (err) {
      console.warn('Failed to write to log file:', err);
    }
  }
}

function normalizeAddress(raw: string, label: string): Address {
  const cleaned = raw.replace(/['"]/g, '').trim();
  if (!cleaned || !isAddress(cleaned, { strict: false })) {
    throw new Error(`${label} 不是有效地址: ${raw}`);
  }
  return getAddress(cleaned);
}

/**
 * Per-user Proxy model:
 * - operator's userToSpender[operator] is the only Proxy this script drives
 * - sync/batch/maintain sender must equal proxy.owner()
 */
async function main() {
  const [walletClient] = await hre.viem.getWalletClients();
  const publicClient = await hre.viem.getPublicClient();
  const operator = walletClient.account.address;
  log(`操作员: ${operator}`);

  const dataSource = normalizeAddress(process.env.DATA_SOURCE ?? '', 'DATA_SOURCE');
  const processMethod = process.env.PROCESS_METHOD ?? 'single';

  const deploymentsDir = path.join(__dirname, '../deployments');
  const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
  if (!fs.existsSync(deploymentFile)) {
    throw new Error(`缺少部署文件: ${deploymentFile}`);
  }

  const deployData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) as {
    spenderFactory?: Address;
  };
  if (!deployData.spenderFactory) {
    throw new Error('deployment JSON 缺少 spenderFactory');
  }

  const factory = await hre.viem.getContractAt('SyncNodeFactory', deployData.spenderFactory);
  const processorAddress = (await factory.read.userToSpender([operator])) as Address;
  if (!processorAddress || processorAddress.toLowerCase() === zeroAddress.toLowerCase()) {
    throw new Error(`操作员 ${operator} 没有对应 SyncNode Proxy，请先 yarn create-node`);
  }
  log(`使用节点 Proxy: ${processorAddress}`);

  const processor = await hre.viem.getContractAt('SyncEngineV2', processorAddress);
  const owner = (await processor.read.owner()) as Address;
  const ops = (await processor.read.ops()) as Address;
  log(`节点 owner: ${owner}`);
  log(`节点 ops: ${ops}`);

  if (ops.toLowerCase() === zeroAddress.toLowerCase()) {
    throw new Error('SyncEngine 尚未正确初始化：ops == zeroAddress');
  }
  if (owner.toLowerCase() !== operator.toLowerCase() && ops.toLowerCase() !== operator.toLowerCase()) {
    throw new Error(
      `操作员既不是节点 owner 也不是 ops，无法调用 sync/batch/maintain (owner=${owner}, ops=${ops})`,
    );
  }

  const amount = (await processor.read.calculate([dataSource, owner])) as bigint;
  log(`可同步额度: ${amount.toString()}`);

  if (amount === 0n && processMethod !== 'maintain') {
    log('可同步额度为 0，跳过', 'warn');
    return;
  }

  if (processMethod === 'single') {
    const { request } = await publicClient.simulateContract({
      address: processorAddress,
      abi: processor.abi,
      functionName: 'sync',
      args: [dataSource, owner, amount],
      account: walletClient.account,
    });
    const tx = await walletClient.writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash: tx });
    log(`single sync 完成: ${tx}`, 'success');
  } else if (processMethod === 'maintain') {
    const { request } = await publicClient.simulateContract({
      address: processorAddress,
      abi: processor.abi,
      functionName: 'maintain',
      args: [[dataSource], [owner]],
      account: walletClient.account,
    });
    const tx = await walletClient.writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash: tx });
    log(`maintain 完成: ${tx}`, 'success');
  } else if (processMethod === 'batch') {
    const payload = encodeAbiParameters(
      [
        { name: 'token', type: 'address' },
        { name: 'owner', type: 'address' },
        { name: 'amount', type: 'uint256' },
      ],
      [dataSource, owner, amount],
    );
    const { request } = await publicClient.simulateContract({
      address: processorAddress,
      abi: processor.abi,
      functionName: 'batch',
      args: [[payload]],
      account: walletClient.account,
    });
    const tx = await walletClient.writeContract(request);
    await publicClient.waitForTransactionReceipt({ hash: tx });
    log(`batch 完成: ${tx}`, 'success');
  } else {
    throw new Error(`未知 PROCESS_METHOD: ${processMethod}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    log(`同步失败: ${error instanceof Error ? error.message : String(error)}`, 'error');
    process.exit(1);
  });
