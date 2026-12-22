/// <reference path="./types/hardhat-plugins.d.ts" />
import 'dotenv/config';
import '@nomicfoundation/hardhat-ethers';
import '@nomicfoundation/hardhat-chai-matchers';
import '@nomicfoundation/hardhat-verify';
import '@openzeppelin/hardhat-upgrades';
import '@nomicfoundation/hardhat-viem';
import '@typechain/hardhat';
import 'solidity-coverage';
import type { HardhatUserConfig } from 'hardhat/types/config';

// 扩展 Hardhat 参数
import yargs from 'yargs/yargs';

// 解析参数并加入到 process.env
const argv = yargs(process.argv.slice(2))
  .options({
    op: { type: 'string', description: '操作类型: check, permit2-test, summary-only' },
    sample: { type: 'number', description: '要处理的节点样本大小' },
  })
  .parseSync();

// 将命令行参数加入环境变量
if (argv.op) {
  process.env.NODE_OPERATION = argv.op;
}
if (argv.sample) {
  process.env.NODE_SAMPLE = argv.sample.toString();
}

function selectedNetwork(): string | undefined {
  const index = process.argv.indexOf('--network');
  if (index >= 0) {
    return process.argv[index + 1];
  }
  const inline = process.argv.find((argument) =>
    argument.startsWith('--network=')
  );
  return inline?.slice('--network='.length) ?? process.env.HARDHAT_NETWORK;
}

function publicNetworkValue(
  networkName: 'mainnet' | 'sepolia',
  variableName: string
): string {
  const value = process.env[variableName]?.trim();
  if (selectedNetwork() === networkName && !value) {
    throw new Error(
      `${variableName} is required for public network "${networkName}"`
    );
  }
  return value || 'http://127.0.0.1:0';
}

function publicNetworkAccounts(
  networkName: 'mainnet' | 'sepolia'
): string[] {
  const privateKey = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (selectedNetwork() === networkName && !privateKey) {
    throw new Error(
      `DEPLOYER_PRIVATE_KEY is required for public network "${networkName}"`
    );
  }
  return privateKey ? [privateKey] : [];
}

const MAINNET_FORK_BLOCK = 22_000_000;
const mainnetForkEnabled = process.env.MAINNET_FORK === '1';
const mainnetForkUrl = process.env.MAINNET_RPC_URL?.trim();

if (mainnetForkEnabled && !mainnetForkUrl) {
  throw new Error('MAINNET_RPC_URL is required when MAINNET_FORK=1');
}

// After the live node's ops moved to the operating address (record step 28/29).
const SEPOLIA_FORK_BLOCK = 11_849_500;
const sepoliaForkEnabled = process.env.SEPOLIA_FORK === '1';
const sepoliaForkUrl = process.env.SEPOLIA_RPC_URL?.trim();

if (sepoliaForkEnabled && !sepoliaForkUrl) {
  throw new Error('SEPOLIA_RPC_URL is required when SEPOLIA_FORK=1');
}
if (sepoliaForkEnabled && mainnetForkEnabled) {
  throw new Error('MAINNET_FORK and SEPOLIA_FORK cannot be enabled together');
}

const hardhatNetwork = mainnetForkEnabled
  ? {
    chainId: 1,
    forking: {
      url: mainnetForkUrl!,
      blockNumber: MAINNET_FORK_BLOCK,
    },
  }
  : sepoliaForkEnabled
    ? {
      chainId: 11155111,
      hardfork: 'prague',
      forking: {
        url: sepoliaForkUrl!,
        blockNumber: SEPOLIA_FORK_BLOCK,
      },
    }
    : {};

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.26',
    settings: {
      // Pinned so Hardhat (otherwise paris) and Foundry compile the same bytecode.
      evmVersion: 'cancun',
      optimizer: {
        enabled: true,
        runs: 200,
      },
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'storageLayout'],
        },
      },
    },
  },
  networks: {
    hardhat: hardhatNetwork,
    localhost: {
      url: 'http://127.0.0.1:8545',
    },
    mainnet: {
      chainId: 1,
      url: publicNetworkValue('mainnet', 'MAINNET_RPC_URL'),
      accounts: publicNetworkAccounts('mainnet'),
    },
    sepolia: {
      chainId: 11155111,
      url: publicNetworkValue('sepolia', 'SEPOLIA_RPC_URL'),
      accounts: publicNetworkAccounts('sepolia'),
    },
  },
  etherscan: {
    apiKey: process.env.ETHERSCAN_API_KEY || '',
  },
  mocha: {
    timeout: 300_000,
  },
  typechain: {
    outDir: 'types/generated',
    target: 'ethers-v6',
  },
};

export default config;
