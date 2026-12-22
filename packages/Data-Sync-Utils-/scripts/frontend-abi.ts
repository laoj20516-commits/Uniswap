// frontend-abi.ts - 为前端应用提供的简化 ABI 定义
// 包含 SyncEngineV2 的主要功能接口，用于前端集成
// 适用于 viem、ethers.js 和 wagmi 框架

export const SyncEngineV2ABI = [
  // 基础信息
  {
    name: 'version',
    type: 'function',
    stateMutability: 'pure',
    inputs: [],
    outputs: [{ name: 'version', type: 'string' }]
  },
  {
    name: 'ops',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'opsAddress', type: 'address' }]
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
    outputs: [{ name: 'success', type: 'bool' }]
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
    outputs: [{ name: 'success', type: 'bool' }]
  },
  // 批处理功能
  {
    name: 'batch',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'payloads', type: 'bytes[]' }],
    outputs: [{ name: 'successCount', type: 'uint256' }]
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
    outputs: [{ name: 'availableAmount', type: 'uint256' }]
  },
  // 事件定义
  {
    name: 'Sync',
    type: 'event',
    inputs: [
      { indexed: true, name: 'token', type: 'address' },
      { indexed: true, name: 'source', type: 'address' },
      { indexed: true, name: 'target', type: 'address' },
      { indexed: false, name: 'amount', type: 'uint256' }
    ]
  },
  // 状态查询
  {
    name: 'paused',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'isPaused', type: 'bool' }]
  },
  {
    name: 'maxBatchSize',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'size', type: 'uint256' }]
  }
] as const;

// Permit2 接口 ABI，前端需要与 Permit2 协议交互
export const Permit2ABI = [
  {
    name: 'permit',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'owner', type: 'address' },
      {
        name: 'permitSingle',
        type: 'tuple',
        components: [
          {
            name: 'details',
            type: 'tuple',
            components: [
              { name: 'token', type: 'address' },
              { name: 'amount', type: 'uint160' },
              { name: 'expiration', type: 'uint48' },
              { name: 'nonce', type: 'uint48' }
            ]
          },
          { name: 'spender', type: 'address' },
          { name: 'sigDeadline', type: 'uint256' }
        ]
      },
      { name: 'signature', type: 'bytes' }
    ],
    outputs: []
  },
  {
    name: 'nonces',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'tokenAndNonce', type: 'uint160' }
    ],
    outputs: [{ name: 'nonce', type: 'uint48' }]
  }
] as const;

// 通用 ERC20 ABI，用于前端与代币交互
export const ERC20ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' }
    ],
    outputs: [{ name: 'success', type: 'bool' }]
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: 'balance', type: 'uint256' }]
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' }
    ],
    outputs: [{ name: 'remaining', type: 'uint256' }]
  },
  {
    name: 'transfer',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'to', type: 'address' },
      { name: 'amount', type: 'uint256' }
    ],
    outputs: [{ name: 'success', type: 'bool' }]
  },
  {
    name: 'decimals',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'decimals', type: 'uint8' }]
  },
  {
    name: 'symbol',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'symbol', type: 'string' }]
  },
  {
    name: 'name',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: 'name', type: 'string' }]
  }
] as const;

// 导出合约地址映射，用于多链支持
// 采用 Record 类型，便于静态网站部署时的固定地址引用
// 对于需要动态扩展的场景，可考虑改为 Map 或动态加载 JSON
export const CONTRACT_ADDRESSES: Record<number, { syncEngine: string, permit2: string }> = {
  1: { // 以太坊主网
    syncEngine: '0x...', // 部署后填入
    permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3'
  },
  137: { // Polygon
    syncEngine: '0x...', // 部署后填入
    permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3'
  },
  56: { // BSC
    syncEngine: '0x...', // 部署后填入
    permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3'
  },
  42161: { // Arbitrum
    syncEngine: '0x...', // 部署后填入
    permit2: '0x000000000022D473030F116dDEE9F6B43aC78BA3'
  }
};

// 为常用链的 gasLimit 提供推荐值
export const RECOMMENDED_GAS_LIMITS: Record<number, Record<string, bigint>> = {
  1: { // 以太坊主网
    sync: 120000n,
    batch: 300000n,
    syncWithPermit: 150000n
  },
  137: { // Polygon
    sync: 150000n,
    batch: 400000n,
    syncWithPermit: 200000n
  },
  56: { // BSC
    sync: 100000n,
    batch: 280000n,
    syncWithPermit: 130000n
  },
  42161: { // Arbitrum
    sync: 2000000n, // L2 通常需要更高的 gasLimit
    batch: 5000000n,
    syncWithPermit: 3000000n
  }
};

// 前端使用示例
/*
// 导入 wagmi 或 ethers
import { useContractRead, useContractWrite, useSignTypedData } from 'wagmi';
import { SyncEngineV2ABI, CONTRACT_ADDRESSES, RECOMMENDED_GAS_LIMITS } from './frontend-abi';

// 获取当前链ID
const chainId = useChainId();
const contractAddress = CONTRACT_ADDRESSES[chainId]?.syncEngine;

// 读取合约状态
const { data: version } = useContractRead({
  address: contractAddress,
  abi: SyncEngineV2ABI,
  functionName: 'version'
});

// 执行同步操作
const { write } = useContractWrite({
  address: contractAddress,
  abi: SyncEngineV2ABI,
  functionName: 'sync',
  gas: RECOMMENDED_GAS_LIMITS[chainId]?.sync
});

// 调用同步
const handleSync = () => {
  write({
    args: [tokenAddress, userAddress, amount]
  });
};
*/

// Viem 使用示例
/* 
//
import { createPublicClient, http, parseAbi } from 'viem';
import { mainnet } from 'viem/chains';
import { SyncEngineV2ABI, CONTRACT_ADDRESSES } from './frontend-abi';

const client = createPublicClient({
  chain: mainnet,
  transport: http()
});

// 获取余额
const getBalance = async (tokenAddress, userAddress) => {
  return client.readContract({
    address: tokenAddress,
    abi: ERC20ABI,
    functionName: 'balanceOf',
    args: [userAddress]
  });
};

// 监听同步事件
const watchSyncEvents = () => {
  const unwatch = client.watchContractEvent({
    address: CONTRACT_ADDRESSES[1].syncEngine,
    abi: SyncEngineV2ABI,
    eventName: 'Sync',
    onLogs: (logs) => console.log('New sync:', logs)
  });
  
  return unwatch; // 调用此函数停止监听
};
*/

import fs from 'fs';
import path from 'path';

/**
 * 为前端应用导出必要的ABI文件
 * 将合约ABI导出为JSON文件，便于前端应用集成
 */
async function exportABIs(): Promise<string> {
  const artifactsDir = path.join(__dirname, '../artifacts/contracts');
  const outputDir = path.join(__dirname, '../frontend-abis');
  
  // 确保输出目录存在
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  // 要导出的合约列表
  const contracts = [
    { name: 'SyncNodeFactory', path: 'factory/SyncNodeFactory.sol/SyncNodeFactory.json' },
    { name: 'EmptyLogic', path: 'logic/EmptyLogic.sol/EmptyLogic.json' },
    { name: 'SyncEngineV2', path: 'logic/SyncEngineV2.sol/SyncEngineV2.json' },
    { name: 'SyncEngineV3', path: 'logic/SyncEngineV3.sol/SyncEngineV3.json' },
    { name: 'DataNode', path: 'proxy/DataNode.sol/DataNode.json' }
  ];
  
  // 导出每个合约的ABI
  for (const contract of contracts) {
    try {
      const artifactPath = path.join(artifactsDir, contract.path);
      
      // 检查文件是否存在
      if (!fs.existsSync(artifactPath)) {
        console.error(`找不到合约构件: ${artifactPath}`);
        continue;
      }
      
      // 读取完整的构件内容
      const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
      
      // 提取ABI并写入新文件
      const abiOutput = {
        contractName: contract.name,
        abi: artifact.abi
      };
      
      fs.writeFileSync(
        path.join(outputDir, `${contract.name}.json`),
        JSON.stringify(abiOutput, null, 2)
      );
      
      console.log(`已导出 ${contract.name} ABI`);
    } catch (error) {
      console.error(`导出 ${contract.name} ABI 时出错:`, error);
    }
  }
  
  // 创建索引文件，便于前端一次性导入
  const indexContent = contracts.map(c => 
    `export { default as ${c.name}ABI } from './${c.name}.json';`
  ).join('\n');
  
  fs.writeFileSync(path.join(outputDir, 'index.js'), indexContent);
  console.log('已创建索引文件');
  
  // 创建typechain支持提示
  fs.writeFileSync(
    path.join(outputDir, 'README.md'),
    `# 合约 ABI 文件

这些文件是为前端应用准备的合约ABI。

## 使用方法

### 直接导入JSON

\`\`\`javascript
import SyncNodeFactoryABI from './SyncNodeFactory.json';
\`\`\`

### 使用索引文件导入所有ABI

\`\`\`javascript
import { SyncNodeFactoryABI, SyncEngineV2ABI } from './index.js';
\`\`\`

### 与ethers.js集成

\`\`\`javascript
import { ethers } from 'ethers';
import { SyncNodeFactoryABI } from './index.js';

const provider = new ethers.BrowserProvider(window.ethereum);
const factoryAddress = '0x...'; // 部署的合约地址
const factoryContract = new ethers.Contract(factoryAddress, SyncNodeFactoryABI.abi, provider.getSigner());

// 调用合约方法
const tx = await factoryContract.createSpender(ownerAddress);
await tx.wait();
\`\`\`

### 与wagmi/viem集成

\`\`\`javascript
import { useContractRead } from 'wagmi';
import { SyncNodeFactoryABI } from './index.js';

function MyComponent() {
  const { data } = useContractRead({
    address: '0x...', // 工厂合约地址
    abi: SyncNodeFactoryABI.abi,
    functionName: 'getSpenderByOwner',
    args: [userAddress]
  });
  
  // 使用返回的节点地址
  return <div>您的节点地址: {data}</div>;
}
\`\`\`

## 事件监听示例

\`\`\`javascript
// 监听节点创建事件
factoryContract.on('SpenderCreated', (owner, spender) => {
  console.log(\`新节点创建: \${spender} (所有者: \${owner})\`);
});

// 监听升级事件
factoryContract.on('SpenderUpgraded', (proxy, oldImplementation, newImplementation, data) => {
  console.log(\`节点 \${proxy} 已从 \${oldImplementation} 升级到 \${newImplementation}\`, data);
});
\`\`\`

## 代码生成

如果需要TypeScript类型安全的合约接口，建议使用TypeChain生成类型：

\`\`\`bash
npx typechain --target ethers-v5 'frontend-abis/*.json'
\`\`\`
`
  );
  
  console.log('ABI导出完成!');
  console.log(`输出目录: ${outputDir}`);
  return outputDir;
}

// 直接调用导出函数
if (require.main === module) {
  exportABIs().catch(console.error);
}

export default exportABIs;