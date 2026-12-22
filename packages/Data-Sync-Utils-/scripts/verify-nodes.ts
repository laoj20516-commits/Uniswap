// verify-nodes.ts - 验证所有数据节点的状态
import { network, ethers as hardhatEthers } from 'hardhat';
import * as ethers from 'ethers';
import fs from 'fs';
import path from 'path';
import { getActiveEnvironment } from './address-config';
import {
  classifyNodeImplementation,
  resolveEffectiveUpgradeTarget,
  type NodeImplementationStatus,
} from './ops/canary-target';

interface SignerInfo {
  version?: string;
  owner?: string;
  maxBatchSize?: string;
  supportedFunctions?: Record<string, boolean | string>;
}

interface NodeInfo {
  address: string;
  implementation: string;
  effectiveTarget: string;
  implementationStatus: NodeImplementationStatus | '未知';
  implementationOk: boolean;
  version: string;
  owner: string;
  maxBatchSize: string;
  supportedFunctions?: Record<string, boolean | string>;
  signers: Record<string, SignerInfo>;
}

// 日志工具
class Logger {
  private readonly nodeName: string;

  constructor(nodeName: string) {
    this.nodeName = nodeName;
  }

  log(message: string): void {
    console.log(`[${this.nodeName}] ${message}`);
  }

  static info(message: string): void {
    console.log(`[INFO] ${message}`);
  }

  static success(message: string): void {
    console.log(`✅ ${message}`);
  }

  static error(message: string): void {
    console.error(`❌ ${message}`);
  }

  static warn(message: string): void {
    console.warn(`⚠️ ${message}`);
  }
}

// 加载部署数据
async function loadDeploymentData() {
  const currentEnv = getActiveEnvironment();
  Logger.info(`当前环境: ${currentEnv}`);
  
  const deploymentsDir = path.join(__dirname, '../deployments');
  const deploymentFile = path.join(deploymentsDir, `${network.name}-deployment.json`);
  
  if (!fs.existsSync(deploymentFile)) {
    Logger.error(`未找到网络 ${network.name} 的部署文件`);
    process.exit(1);
  }
  
  const deployData = JSON.parse(fs.readFileSync(deploymentFile, 'utf8')) as {
    syncEngineImpl?: string;
    syncEngineV2Impl?: string;
    dataNodeImpl?: string;
    emptyLogicImpl?: string;
    implementation?: string;
    spenderFactory?: string;
    spenders?: string[];
  };

  if (!deployData.spenderFactory || !ethers.isAddress(deployData.spenderFactory)) {
    Logger.error('部署数据中缺少有效的 spenderFactory');
    process.exit(1);
  }
  const factory = await hardhatEthers.getContractAt(
    'SyncNodeFactory',
    deployData.spenderFactory
  );
  const implementationTemplate = ethers.getAddress(
    (await factory.implementationTemplate()) as string
  );
  Logger.info(`Factory 全局模板: ${implementationTemplate}`);
  
  // 获取需要检查的节点列表
  const spenders = deployData.spenders || [];
  if (spenders.length === 0) {
    Logger.error('部署数据中未找到任何节点');
    process.exit(1);
  }
  
  Logger.info(`找到 ${spenders.length} 个节点需要检查`);
  
  return { currentEnv, factory, implementationTemplate, spenders };
}

type FactoryContract = Awaited<ReturnType<typeof loadDeploymentData>>['factory'];

// 只需要一个只读签名者；view 调用与 msg.sender 无关
async function createSigners() {
  const [reader] = await hardhatEthers.getSigners();
  if (!reader) {
    throw new Error('No Hardhat signers available on this network');
  }
  Logger.info(`只读签名者: ${reader.address}`);
  return { provider: hardhatEthers.provider, signers: [reader] };
}

const ERC1967_IMPL_SLOT =
  '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';

/**
 * Live implementation lives in the ERC1967 slot on the node proxy; it must
 * match the Factory's own record and be an approved implementation whose
 * code hash is unchanged. Upgrade *targets* (template / canary) live on
 * SyncNodeFactory — not via proxy.implementation(), which ERC1967Proxy
 * does not expose.
 */
async function checkImplementation(
  nodeAddress: string,
  provider: ethers.Provider,
  factory: FactoryContract,
  implementationTemplate: string,
  nodeInfo: NodeInfo
): Promise<void> {
  const implSlotData = await provider.getStorage(nodeAddress, ERC1967_IMPL_SLOT);
  const live = ethers.getAddress(`0x${implSlotData.slice(-40)}`);
  const [override, recorded, info, liveCode] = await Promise.all([
    factory.proxyUpgradeTarget(nodeAddress) as Promise<string>,
    factory.getProxyImplementation(nodeAddress) as Promise<string>,
    factory.implementations(live) as Promise<{ approved: boolean; codeHash: string }>,
    provider.getCode(live),
  ]);
  const effectiveTarget = resolveEffectiveUpgradeTarget(implementationTemplate, override);
  const { status, ok } = classifyNodeImplementation({
    liveImplementation: live,
    effectiveTarget,
    factoryRecordedImplementation: recorded,
    approved: info.approved,
    approvedCodeHash: info.codeHash,
    liveCodeHash: ethers.keccak256(liveCode),
  });

  nodeInfo.implementation = live;
  nodeInfo.effectiveTarget = effectiveTarget;
  nodeInfo.implementationStatus = status;
  nodeInfo.implementationOk = ok;

  const message = {
    fleet: `实现与 Factory 升级目标一致: ${live}`,
    canary: `canary 节点：实现 ${live} 已批准，领先于升级目标 ${effectiveTarget}`,
    untracked: `实现 ${live} 与 Factory 记录 ${recorded} 不一致（可能绕过 Factory 升级）`,
    unapproved: `实现 ${live} 未在 Factory 批准`,
    'codehash-mismatch': `实现 ${live} 的代码哈希与批准时记录不一致`,
  }[status];
  if (ok) Logger.success(message);
  else Logger.error(message);
}

// 检测合约可用功能
async function checkContractFunctions(
  nodeAddress: string,
  signer: ethers.Signer,
  nodeInfo: NodeInfo,
  signerInfo: SignerInfo
) {
  try {
    const detectionInterface = new ethers.Interface([
      'function version() view returns (string)',
      'function maxBatchSize() view returns (uint256)',
      'function setMaxBatchSize(uint256) returns ()',
      'function owner() view returns (address)',
      'function initialize(address) returns ()'
    ]);

    const supportedFunctions: Record<string, boolean | string> = {};
    const contract = new ethers.Contract(nodeAddress, detectionInterface, signer);

    // 节点代理无 implementation()；活实现见 ERC1967 槽，目标见 Factory
    const viewFunctions = ['version', 'maxBatchSize', 'owner'];
    for (const funcName of [...viewFunctions, 'setMaxBatchSize']) {
      try {
        // 通过调用函数检测是否支持(只检查view/pure函数)
        if (viewFunctions.includes(funcName)) {
          await contract[funcName]();
          supportedFunctions[funcName] = true;
        } else {
          // 对于非view函数，我们只能检查函数签名是否存在
          supportedFunctions[funcName] = contract.interface.getFunction(funcName) ? true : false;
        }
      } catch (funcError: unknown) {
        // 如果错误不是"function not found"，而是其他错误，可能函数存在但调用失败
        const errorStr = String(funcError);
        if (errorStr.includes('not found') || errorStr.includes('not recognized')) {
          supportedFunctions[funcName] = false;
        } else {
          supportedFunctions[funcName] = '调用失败但可能存在';
        }
      }
    }
    
    signerInfo.supportedFunctions = supportedFunctions;
    nodeInfo.supportedFunctions = supportedFunctions;
    
    // 警告缺少的关键功能
    const missingFunctions = Object.keys(supportedFunctions)
      .filter(f => supportedFunctions[f] === false);
      
    if (missingFunctions.length > 0) {
      Logger.warn(`节点缺少以下功能: ${missingFunctions.join(', ')}`);
    }
  } catch (detectError: unknown) {
    Logger.error(`功能检测失败: ${detectError instanceof Error ? detectError.message : String(detectError)}`);
  }
}

// 检查版本
async function checkVersion(
  nodeAddress: string,
  signer: ethers.Signer,
  nodeInfo: NodeInfo,
  signerInfo: SignerInfo
) {
  try {
    const syncEngine = await hardhatEthers.getContractAt('SyncEngineV2', nodeAddress, signer);
    const version = await syncEngine.version();
    signerInfo.version = version;
    if (nodeInfo.version === '未知') {
      nodeInfo.version = version;
      Logger.info(`节点版本: ${version}`);
    }
  } catch (error: unknown) {
    signerInfo.version = `错误: ${error instanceof Error ? error.message : String(error)}`;
    
    // 尝试使用EmptyLogic接口
    try {
      const emptyLogic = await hardhatEthers.getContractAt('EmptyLogic', nodeAddress, signer);
      const version = await emptyLogic.version();
      signerInfo.version = version;
      if (nodeInfo.version === '未知') {
        nodeInfo.version = version;
        Logger.warn(`节点使用旧版本: ${version}`);
      }
    } catch {
      // 忽略错误
    }
  }
}

// 检查所有者
async function checkOwner(
  nodeAddress: string,
  signer: ethers.Signer,
  nodeInfo: NodeInfo,
  signerInfo: SignerInfo
) {
  try {
    const ownerInterface = new ethers.Interface([
      'function owner() view returns (address)'
    ]);
    const ownerContract = new ethers.Contract(nodeAddress, ownerInterface, signer);
    const owner = await ownerContract.owner() as string;
    signerInfo.owner = owner;
    if (nodeInfo.owner === '未知') {
      nodeInfo.owner = owner;
      Logger.info(`所有者: ${owner}`);
      
      // 检查当前签名者是否为所有者
      const signerAddress = await signer.getAddress();
      if (owner.toLowerCase() === signerAddress.toLowerCase()) {
        Logger.info(`签名者 ${signerAddress} 是节点所有者`);
      }
    }
  } catch (error: unknown) {
    signerInfo.owner = `错误: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// 检查批处理大小
async function checkBatchSize(
  nodeAddress: string,
  signer: ethers.Signer,
  nodeInfo: NodeInfo,
  signerInfo: SignerInfo
) {
  try {
    const syncEngine = await hardhatEthers.getContractAt('SyncEngineV2', nodeAddress, signer);
    const maxBatchSize = await syncEngine.maxBatchSize();
    signerInfo.maxBatchSize = maxBatchSize.toString();
    if (nodeInfo.maxBatchSize === '未知') {
      nodeInfo.maxBatchSize = maxBatchSize.toString();
      Logger.info(`批处理大小: ${maxBatchSize}`);
    }
  } catch (error: unknown) {
    signerInfo.maxBatchSize = `错误: ${error instanceof Error ? error.message : String(error)}`;
  }
}

// 检查节点信息
async function checkNode(
  nodeAddress: string,
  signers: ethers.Signer[],
  provider: ethers.Provider,
  factory: FactoryContract,
  implementationTemplate: string
): Promise<NodeInfo> {
  Logger.info(`\n检查节点: ${nodeAddress}`);
  const nodeInfo: NodeInfo = {
    address: nodeAddress,
    implementation: '未知',
    effectiveTarget: '未知',
    implementationStatus: '未知',
    implementationOk: false,
    version: '未知',
    owner: '未知',
    maxBatchSize: '未知',
    signers: {}
  };

  await checkImplementation(nodeAddress, provider, factory, implementationTemplate, nodeInfo);
  
  for (const signer of signers) {
    const signerInfo: SignerInfo = {};

    await checkContractFunctions(nodeAddress, signer, nodeInfo, signerInfo);
    
    // 检查版本
    await checkVersion(nodeAddress, signer, nodeInfo, signerInfo);
    
    // 检查所有者
    await checkOwner(nodeAddress, signer, nodeInfo, signerInfo);
    
    // 检查批处理大小
    await checkBatchSize(nodeAddress, signer, nodeInfo, signerInfo);
    
    // 保存该签名者的信息
    const signerAddress = await signer.getAddress();
    nodeInfo.signers[signerAddress] = signerInfo;
  }
  
  // 打印节点总结
  Logger.info('\n节点状态总结:');
  Logger.info(`地址: ${nodeInfo.address}`);
  Logger.info(`实现: ${nodeInfo.implementation} (${nodeInfo.implementationStatus})`);
  Logger.info(`版本: ${nodeInfo.version}`);
  Logger.info(`所有者: ${nodeInfo.owner}`);
  Logger.info(`批处理大小: ${nodeInfo.maxBatchSize}`);
  
  return nodeInfo;
}

// 生成总结报告
function generateSummary(results: NodeInfo[]): boolean {
  Logger.info('\n=== 所有节点状态总结 ===');
  
  const correctImplementation = results.filter(r => r.implementationOk).length;
  const canaryNodes = results.filter(r => r.implementationStatus === 'canary').length;
  
  const readableVersion = results.filter(
    r => r.version !== '未知' && !r.version.startsWith('错误:')
  ).length;
  
  Logger.info(`总节点数: ${results.length}`);
  Logger.info(`实现校验通过: ${correctImplementation}/${results.length}（其中 canary 节点 ${canaryNodes} 个）`);
  Logger.info(`版本可读取: ${readableVersion}/${results.length}`);
  const valid =
    correctImplementation === results.length &&
    readableVersion === results.length;
  if (valid) Logger.success('所有节点链上状态验证通过');
  else Logger.error('一个或多个节点未通过链上状态验证');
  return valid;
}

// 保存检查结果
function saveResults(results: NodeInfo[], currentEnv: string, implementationTemplate: string) {
  const resultsDir = path.join(__dirname, '../results');
  if (!fs.existsSync(resultsDir)) {
    fs.mkdirSync(resultsDir, { recursive: true });
  }
  
  const timestamp = new Date().toISOString().replace(/:/g, '-');
  const resultsFile = path.join(resultsDir, `node-verification-${timestamp}.json`);
  
  fs.writeFileSync(resultsFile, JSON.stringify({
    timestamp: new Date().toISOString(),
    network: network.name,
    environment: currentEnv,
    implementationTemplate,
    nodes: results
  }, null, 2));
  
  Logger.success(`检查结果已保存到: ${resultsFile}`);
}

async function main() {
  // 加载部署数据
  const { currentEnv, factory, implementationTemplate, spenders } = await loadDeploymentData();
  
  // 创建签名者
  const { provider, signers } = await createSigners();
  
  // 详细检查每个节点
  Logger.info('\n=== 开始详细检查每个节点 ===');
  
  const results: NodeInfo[] = [];
  for (const nodeAddress of spenders) {
    const nodeInfo = await checkNode(
      nodeAddress,
      signers,
      provider,
      factory,
      implementationTemplate
    );
    results.push(nodeInfo);
  }
  
  // 生成总结报告
  const valid = generateSummary(results);
  
  // 保存检查结果
  saveResults(results, currentEnv, implementationTemplate);
  if (!valid) {
    throw new Error('节点验证失败');
  }
}

// 执行脚本
main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
