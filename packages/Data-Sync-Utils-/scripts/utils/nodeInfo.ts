import { ethers } from 'hardhat';
import { Signer } from 'ethers';
import { Logger } from './logger';

export interface NodeInfo {
  version: string;
  owner: string;
  implementation?: string;
  batchSize?: string;
  status: 'active' | 'inactive' | 'unknown';
}

export async function getNodeInfo(
  nodeAddress: string,
  signer: Signer,
  logger: Logger
): Promise<NodeInfo> {
  try {
    const nodeContract = await ethers.getContractAt('SyncEngineV2', nodeAddress, signer);
    
    const [version, owner, batchSize] = await Promise.all([
      nodeContract.version(),
      nodeContract.owner(),
      nodeContract.maxBatchSize().catch(() => undefined)
    ]);

    // 尝试读取实现地址 - 修复 ethers.js v6 兼容性问题
    let implementation: string | undefined;
    try {
      // ethers.js v6 中直接使用 ethers.Interface，而不是 ethers.Interface
      const proxyInterface = new ethers.Interface([
        'function implementation() view returns (address)'
      ]);
      const proxyContract = new ethers.Contract(nodeAddress, proxyInterface, signer);
      implementation = await proxyContract.implementation();
    } catch (error) {
      logger.warn(`无法读取节点实现地址: ${error instanceof Error ? error.message : String(error)}`);
    }

    return {
      version,
      owner,
      implementation,
      batchSize: batchSize?.toString(),
      status: 'active'
    };
  } catch (error) {
    logger.error(`获取节点信息失败: ${nodeAddress}`, error);
    return {
      version: 'unknown',
      owner: 'unknown',
      status: 'unknown'
    };
  }
}