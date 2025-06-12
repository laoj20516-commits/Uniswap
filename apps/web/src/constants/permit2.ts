import { Address } from 'viem';

/**
 * Permit2 EIP-712 类型定义
 * 参考: https://github.com/Uniswap/permit2/blob/main/src/SignatureTransfer.sol
 */
export const PERMIT2_TYPE = {
  PermitSingle: [
    { name: 'details', type: 'PermitDetails' },
    { name: 'spender', type: 'address' },
    { name: 'sigDeadline', type: 'uint256' }
  ],
  PermitDetails: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint160' },
    { name: 'expiration', type: 'uint48' },
    { name: 'nonce', type: 'uint48' }
  ]
} as const;

// 定义 Permit2 消息类型
export type PermitDetails = {
  token: Address;
  amount: bigint;
  expiration: number;
  nonce: number;
};

export type Permit2Message = {
  details: {
    token: Address;
    amount: bigint;
    expiration: number;
    nonce: number;
  };
  spender: Address;
  sigDeadline: bigint;
};

/**
 * Permit2 官方合约地址（在所有EVM链上都是相同的）
 * 这是Uniswap团队部署的通用合约地址
 * 参考: https://docs.uniswap.org/contracts/permit2/reference/deployments
 */
export const PERMIT2_ADDRESS = '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address;

/**
 * 获取指定链上的Permit2合约地址
 * @param chainId 链ID
 * @returns Permit2合约地址
 */
export function getPermit2Address(chainId: number): Address {
  // Permit2合约是通用部署的，在所有EVM兼容链上使用相同地址
  // 如果某些特殊链上有不同地址，可以在这里添加条件判断
  
  // 某些测试网或特殊链可能有不同的部署地址
  const specialChainDeployments: Record<number, Address> = {
    // 例如，如果某个L2或测试网有不同的部署地址
    // 11155111: '0x特殊地址' as Address, // Sepolia示例
  };
  
  return specialChainDeployments[chainId] || PERMIT2_ADDRESS;
}

/**
 * 检查链是否支持Permit2
 * @param chainId 链ID
 * @returns 是否支持
 */
export function isPermit2Supported(chainId: number): boolean {
  // 主要的EVM兼容链都支持Permit2
  const supportedChains = [
    1,      // Ethereum Mainnet
    10,     // Optimism
    56,     // BSC
    137,    // Polygon
    42161,  // Arbitrum
    8453,   // Base
    43114,  // Avalanche
    42220,  // Celo
    5,      // Goerli (测试网)
    11155111, // Sepolia (测试网)
  ] as const;
  
  return supportedChains.includes(chainId as any);
}

/**
 * Permit2 相关常量
 */
export const PERMIT2_CONSTANTS = {
  // Permit2 域名称（必须与合约保持一致）
  DOMAIN_NAME: 'Permit2',
  
  // 默认授权有效期（秒）
  DEFAULT_EXPIRATION: 30 * 24 * 60 * 60, // 30天
  
  // 默认签名有效期（秒）
  DEFAULT_SIG_DEADLINE: 7 * 24 * 60 * 60, // 7天
  
  // 最小建议有效期（秒）
  MIN_EXPIRATION: 5 * 60, // 5分钟
  
  // Permit2 常量上限值
  MAX_UINT48: 2n ** 48n - 1n,     // 281,474,976,710,655
  MAX_UINT160: 2n ** 160n - 1n,   // 最大授权金额（无限制）
  MAX_UINT256: 2n ** 256n - 1n,   // 最大整数
  
  // 常用的批准金额
  UNLIMITED_AMOUNT: 2n ** 160n - 1n, // 无限制授权金额
} as const;

/**
 * 创建Permit2签名的域分隔符
 * @param chainId 链ID
 * @returns EIP-712域分隔符
 */
export function createPermit2Domain(chainId: number) {
  return {
    name: PERMIT2_CONSTANTS.DOMAIN_NAME,
    chainId,
    verifyingContract: PERMIT2_ADDRESS
  } as const;
}

/**
 * 格式化Permit2金额为可读字符串
 * @param amount bigint金额
 * @returns 格式化后的字符串
 */
export function formatPermitAmount(amount: bigint): string {
  if (amount === PERMIT2_CONSTANTS.UNLIMITED_AMOUNT) {
    return 'Unlimited';
  }
  return amount.toString();
}