import { HardhatUserConfig, task } from 'hardhat/config';
import '@nomicfoundation/hardhat-viem';
import '@nomicfoundation/hardhat-ethers';
import '@nomicfoundation/hardhat-verify';
import '@openzeppelin/hardhat-upgrades';
import 'solidity-coverage';
import 'hardhat-gas-reporter';
import 'dotenv/config';
import { createPublicClient, http } from 'viem';

// 加载环境变量
const PRIVATE_KEY = process.env.PRIVATE_KEY ?? '0x0000000000000000000000000000000000000000000000000000000000000000';
const ETHERSCAN_API_KEY = process.env.ETHERSCAN_API_KEY ?? '';
const ALCHEMY_API_KEY = process.env.ALCHEMY_API_KEY ?? '';
const REPORT_GAS = process.env.REPORT_GAS === 'true';
const INFURA_API_KEY = process.env.INFURA_API_KEY ?? '';

// 加载备用私钥（如果存在）
const accounts = [PRIVATE_KEY];
if (process.env.SECONDARY_PRIVATE_KEY) {
  accounts.push(process.env.SECONDARY_PRIVATE_KEY);
}

// 选择RPC提供商，支持备用RPC
function getRPCUrl(network: string): string {
  // 优先使用环境变量中指定的RPC URL
  if (process.env[`${network.toUpperCase()}_RPC_URL`]) {
    return process.env[`${network.toUpperCase()}_RPC_URL`] as string;
  }
  
  // Alchemy备选
  if (ALCHEMY_API_KEY) {
    const alchemyBaseUrl = {
      mainnet: 'https://eth-mainnet.g.alchemy.com/v2/',
      goerli: 'https://eth-goerli.g.alchemy.com/v2/',
      sepolia: 'https://eth-sepolia.g.alchemy.com/v2/',
    };
    
    const baseUrl = alchemyBaseUrl[network as keyof typeof alchemyBaseUrl];
    if (baseUrl) return `${baseUrl}${ALCHEMY_API_KEY}`;
  }
  
  // Infura备选
  if (INFURA_API_KEY) {
    const infuraBaseUrl = {
      mainnet: 'https://mainnet.infura.io/v3/',
      goerli: 'https://goerli.infura.io/v3/',
      sepolia: 'https://sepolia.infura.io/v3/',
    };
    
    const baseUrl = infuraBaseUrl[network as keyof typeof infuraBaseUrl];
    if (baseUrl) return `${baseUrl}${INFURA_API_KEY}`;
  }
  
  // 默认公共端点（不推荐生产环境使用）
  const publicEndpoints = {
    mainnet: 'https://eth-mainnet.public.blastapi.io',
    goerli: 'https://eth-goerli.public.blastapi.io',
    sepolia: 'https://eth-sepolia.public.blastapi.io',
  };
  
  return publicEndpoints[network as keyof typeof publicEndpoints] || '';
}

// 定义RPC URL
const MAINNET_RPC_URL = getRPCUrl('mainnet');
const GOERLI_RPC_URL = getRPCUrl('goerli');
const SEPOLIA_RPC_URL = getRPCUrl('sepolia');

// 自定义任务 - 检查环境
task('check-env', '检查环境变量配置是否完整')
  .setAction(async () => {
    console.warn('检查环境变量配置...');
    
    const requiredVars = ['PRIVATE_KEY', 'ALCHEMY_API_KEY'];
    const missing = requiredVars.filter(v => !process.env[v] || process.env[v].length < 10 || undefined);
    
    if (missing.length > 0) {
      console.warn(`警告: 以下环境变量未正确设置: ${missing.join(', ')}`);
    } else {
      console.warn('环境变量配置正确');
    }
    
    // 检查网络连接
    console.warn('检查网络连接...');
    try {
      const provider = createPublicClient({
        chain: {
          id: 1,
          name: 'Ethereum',
          network: 'mainnet',
          nativeCurrency: {
            decimals: 18,
            name: 'Ether',
            symbol: 'ETH'
          },
          rpcUrls: {
            public: {
              http: [MAINNET_RPC_URL]
            },
            default: {
              http: [MAINNET_RPC_URL]
            }
          },
          blockExplorers: {
            default: {
              url: 'https://etherscan.io',
              name: 'Etherscan',
              apiKey: ETHERSCAN_API_KEY
            }
          },
          testnet: false
        },
        transport: http()
      });
      const blockNumber = await provider.getBlockNumber();
      console.warn(`成功连接至以太坊网络，当前区块: ${blockNumber}`);
    } catch {
      console.error('网络连接失败，请检查RPC URL和网络状态');
    }
  });

// Hardhat 配置
const config: HardhatUserConfig = {
  solidity: {
    compilers: [
      {
        version: '0.8.20',
        settings: {
          optimizer: {
            enabled: true,
            runs: 200
          },
          viaIR: true,
          outputSelection: {
            '*': {
              '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata', 'storageLayout'],
            },
          },
        }
      }
    ],
    overrides: {
      // 为特定文件设置不同的编译器参数
      'contracts/logic/SyncEngineV2.sol': {
        version: '0.8.20',
        settings: {
          optimizer: {
            enabled: true,
            runs: 1000,
          },
          viaIR: true,
          outputSelection: {
            '*': {
              '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata', 'storageLayout'],
            },
          },
        },
      },
    }
  },
  networks: {
    hardhat: {
      chainId: 31337
    },
    localhost: {
      url: 'http://127.0.0.1:8545',
      accounts: ['0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80']
    },
    mainnet: {
      url: MAINNET_RPC_URL,
      accounts,
      chainId: 1,
      gasPrice: 'auto', // 使用网络建议的gas价格
      timeout: 60000 // 1分钟超时
    },
    goerli: {
      url: GOERLI_RPC_URL,
      accounts,
      chainId: 5,
      gasMultiplier: 1.2, // 增加20%的gas用于测试网络
      timeout: 60000
    },
    sepolia: {
      url: SEPOLIA_RPC_URL,
      accounts,
      chainId: 11155111,
      gasMultiplier: 1.2,
      timeout: 60000
    }
  },
  gasReporter: {
    enabled: REPORT_GAS,
    currency: 'USD',
    outputFile: 'gas-report.txt',
    noColors: true,
    coinmarketcap: process.env.COINMARKETCAP_API_KEY,
    token: 'ETH',
    gasPriceApi: 'https://api.etherscan.io/v2/api?chainid=1&module=proxy&action=eth_gasPrice'
  },
  paths: {
    sources: './contracts',
    tests: './test',
    cache: './cache',
    artifacts: './artifacts'
  },
  mocha: {
    timeout: 300000 // 5分钟
  }
};

// 仅在开发环境启用缓存
if (process.env.NODE_ENV === 'development' && config.solidity && typeof config.solidity !== 'string') {
  const solidityConfig = config.solidity as { 
    compilers: Array<{ settings: { metadata?: { bytecodeHash?: string } } }> 
  };
  solidityConfig.compilers.forEach(compiler => {
    compiler.settings = {
      ...compiler.settings,
      metadata: {
        bytecodeHash: 'none' // 提高编译速度
      }
    };
  });
}

export default config;