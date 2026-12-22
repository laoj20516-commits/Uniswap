// address-config.ts - 默认地址和配置管理
import { Address } from 'viem';

export const CANONICAL_PERMIT2_ADDRESS =
  '0x000000000022D473030F116dDEE9F6B43aC78BA3' as Address;

export function resolvePermit2Address(
  chainId: number,
  override = process.env.PERMIT2_ADDRESS
): Address {
  if (
    (chainId === 1 || chainId === 11155111) &&
    override &&
    override.toLowerCase() !== CANONICAL_PERMIT2_ADDRESS.toLowerCase()
  ) {
    throw new Error(
      `Permit2 address overrides are forbidden on chain ${chainId}; ` +
      `expected ${CANONICAL_PERMIT2_ADDRESS}.`
    );
  }

  return (override || CANONICAL_PERMIT2_ADDRESS) as Address;
}

/**
 * 环境类型定义
 */
export type Environment = 'development' | 'testnet' | 'mainnet';

/**
 * Hardhat默认账户映射
 * 仅包含公开地址。私钥绝不存储在源码中。
 */
export const hardhatAccounts = [
  {
    address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  },
  {
    address: '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  },
  {
    address: '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
  },
  {
    address: '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
  },
  {
    address: '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
  },
  {
    address: '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
  },
  {
    address: '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
  },
  {
    address: '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
  },
  {
    address: '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
  },
  {
    address: '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
  },
  {
    address: '0xBcd4042DE499D14e55001CcbB24a551F3b954096',
  },
  {
    address: '0x71bE63f3384f5fb98995898A86B02Fb2426c5788',
  },
  {
    address: '0xFABB0ac9d68B0B445fB7357272Ff202C5651694a',
  },
  {
    address: '0x1CBd3b2770909D4e10f157cABC84C7264073C9Ec',
  },
  {
    address: '0xdF3e18d64BC6A983f673Ab319CCaE4f1a57C7097',
  },
  {
    address: '0xcd3B766CCDd6AE721141F452C550Ca635964ce71',
  },
  {
    address: '0x2546BcD3c84621e976D8185a91A922aE77ECEc30',
  },
  {
    address: '0xbDA5747bFD65F08deb54cb465eB87D40e51B197E',
  },
  {
    address: '0xdD2FD4581271e230360230F9337D5c0430Bf44C0',
  },
  {
    address: '0x8626f6940E2eb28930eFb4CeF49B2d1F2C9C1199',
  }
];

/**
 * 从环境变量获取地址数组
 * @param envName 环境变量名称
 * @returns 地址数组
 */
function getAddressesFromEnv(envName: string): Address[] {
  const addresses = process.env[envName]?.split(',').filter(addr => addr.trim() !== '') || [];
  return addresses.map(addr => addr as Address);
}

/**
 * 默认用户地址配置
 * 优先使用环境变量中的地址
 */
export const addressConfig = {
  // 开发测试环境默认地址
  development: getAddressesFromEnv('NODE_OWNERS') || 
    getAddressesFromEnv('DEV_ADMIN_ADDRESSES') || 
    hardhatAccounts.map(acc => acc.address as Address),
  
  // 测试网环境地址
  testnet: getAddressesFromEnv('TESTNET_ADMIN_ADDRESSES') || 
    hardhatAccounts.map(acc => acc.address as Address),
  
  // 主网环境地址
  mainnet: getAddressesFromEnv('MAINNET_ADMIN_ADDRESSES') || 
    hardhatAccounts.map(acc => acc.address as Address)
};

/**
 * 默认合约地址配置
 */
export const contractAddressConfig = {
  development: {
    factoryAddress: '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512', // 本地测试网络
    syncImplAddress: '0x5fbdb2315678afecb367f032d93f642f64180aa3', // 本地测试网络
    permit2Address: CANONICAL_PERMIT2_ADDRESS
  },
  testnet: {
    factoryAddress: '', // 待填充测试网络地址
    syncImplAddress: '', // 待填充测试网络地址
    permit2Address: CANONICAL_PERMIT2_ADDRESS
  },
  mainnet: {
    factoryAddress: '', // 待填充主网合约地址
    syncImplAddress: '', // 待填充主网合约地址
    permit2Address: CANONICAL_PERMIT2_ADDRESS
  }
};

/**
 * 获取当前活动环境
 * 通过NODE_ENV环境变量确定当前运行环境
 * @param silent 是否静默模式（不打印环境信息）
 * @returns 当前环境类型: 'development', 'testnet', 或 'mainnet'
 */
export function getActiveEnvironment(silent: boolean = false): Environment {
  const env = process.env.NODE_ENV?.toLowerCase() ?? 'development';
  
  // 引入全局标志管理系统
  const { checkAndSetGlobalFlag } = require('../src/utils/globalFlag');
  
  // 使用全局标志系统检查并打印环境信息
  if (!silent && !process.env.NO_ENV_LOG) {
    checkAndSetGlobalFlag('ADDRESS_CONFIG_ENV_PRINTED', () => {
      const envDescription = {
        'development': 'localhost',
        'testnet': '测试网络',
        'mainnet': '生产环境',
        'production': '生产环境'
      }[env] ?? '未知环境';
      console.log(`当前环境: ${env} (${envDescription})`);
    });
  }
  
  if (env.includes('test') || env === 'testnet') {
    return 'testnet';
  } else if (env.includes('prod') || env === 'mainnet' || env === 'production') {
    return 'mainnet';
  } else {
    // 默认为开发环境
    return 'development';
  }
}

/**
 * 获取当前环境的配置信息
 * @returns 当前环境的配置信息，包括环境名称和网络类型
 */
export function getEnvironmentInfo(): {
  name: Environment;
  networkType: string;
  environment: Environment;
  addresses: Address[];
  contracts: typeof contractAddressConfig[Environment];
  } {
  const env = getActiveEnvironment();
  
  // Map environment to network type
  const networkTypeMap = {
    'development': 'localhost',
    'testnet': 'test',
    'mainnet': 'production'
  };
  const networkType = networkTypeMap[env];
  
  // 返回deploy.ts期望的格式
  return {
    name: env,                     // 环境名称
    networkType: networkType,      // 网络类型
    environment: env,              // 兼容旧格式
    addresses: addressConfig[env], // 兼容旧格式
    contracts: contractAddressConfig[env] // 兼容旧格式
  };
}

/**
 * 获取当前环境的用户地址
 * @returns 当前环境的用户地址数组
 */
export function getCurrentAddresses(): Address[] {
  const env = getActiveEnvironment();
  return addressConfig[env];
}

/**
 * 获取当前环境的合约地址配置
 * @returns 当前环境的合约地址对象
 */
export function getCurrentContractAddresses(): {
  factoryAddress: string;
  syncImplAddress: string;
  permit2Address: string;
  } {
  const env = getActiveEnvironment();
  return contractAddressConfig[env];
}

/**
 * 根据环境获取地址列表
 * 与deploy.ts兼容的函数
 * @param env 环境名称
 * @returns 指定环境的地址数组
 */
export function getAddressesByEnvironment(env: Environment): Address[] {
  return addressConfig[env] || [];
}

/**
 * 获取合约地址
 * 与deploy.ts兼容的函数
 * @returns 当前环境的合约地址配置
 */
export function getContractAddresses(): {
  factoryAddress: string;
  syncImplAddress: string;
  permit2Address: string;
  } {
  const env = getActiveEnvironment();
  return contractAddressConfig[env];
}
