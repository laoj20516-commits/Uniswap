import { createPublicClient, http } from 'viem';
import { mainnet, localhost } from 'viem/chains';
import dotenv from 'dotenv';

// 加载环境变量
dotenv.config();

// 确定使用的网络
const network = process.env.NETWORK || 'localhost';

// 创建公共客户端实例
export const publicClient = createPublicClient({
  chain: network === 'mainnet' ? mainnet : localhost,
  transport: http(getRpcUrl())
});

/**
 * 获取RPC URL
 */
function getRpcUrl(): string {
  // 优先使用环境变量中的配置
  const customRpc = process.env.CUSTOM_RPC_URL;
  if (customRpc) {
    return customRpc;
  }
  
  // 如果没有自定义RPC，使用网络特定的RPC
  const networkRpcEnvVar = `${network.toUpperCase()}_RPC_URL`;
  const networkRpc = process.env[networkRpcEnvVar];
  if (networkRpc) {
    return networkRpc;
  }
  
  // 使用通用RPC_URL作为后备
  const genericRpc = process.env.RPC_URL;
  if (genericRpc) {
    return genericRpc;
  }
  
  // 默认本地开发环境
  return 'http://localhost:8545';
}