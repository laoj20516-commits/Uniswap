import { HardhatUserConfig } from 'hardhat/config';
import '@nomicfoundation/hardhat-ethers';
import '@nomicfoundation/hardhat-chai-matchers';
import '@typechain/hardhat';
import { MAINNET_FORK_BLOCK } from './scripts/lib/mainnetFork';

function selectedNetwork(): string | undefined {
  const index = process.argv.indexOf('--network');
  if (index >= 0) {
    return process.argv[index + 1];
  }
  return process.env.HARDHAT_NETWORK;
}

// Only throws when the public network is actually selected and the value is missing,
// so local (hardhat/localhost) runs never require Sepolia secrets.
function sepoliaRpcUrl(): string {
  const value = process.env.SEPOLIA_RPC_URL?.trim();
  if (selectedNetwork() === 'sepolia' && !value) {
    throw new Error('SEPOLIA_RPC_URL is required for --network sepolia');
  }
  return value || 'http://127.0.0.1:0';
}

function sepoliaAccounts(): string[] {
  const key = process.env.DEPLOYER_PRIVATE_KEY?.trim();
  if (selectedNetwork() === 'sepolia' && !key) {
    throw new Error('DEPLOYER_PRIVATE_KEY is required for --network sepolia');
  }
  return key ? [key] : [];
}

// MAINNET_FORK=1 (set by scripts/run-fork-tests.cjs) forks mainnet at a pinned block for the
// canonical-Permit2 suite. Read-only: nothing is ever sent to mainnet.
const mainnetForkEnabled = process.env.MAINNET_FORK === '1';

function hardhatNetwork(): NonNullable<HardhatUserConfig['networks']>['hardhat'] {
  if (!mainnetForkEnabled) {
    return {};
  }
  const url = process.env.MAINNET_RPC_URL?.trim();
  if (!url) {
    throw new Error('MAINNET_RPC_URL is required when MAINNET_FORK=1');
  }
  return { chainId: 1, forking: { url, blockNumber: MAINNET_FORK_BLOCK } };
}

/**
 * Frozen build config for the Transparent baseline:
 * solc 0.8.26 / OZ 5.6.1 / optimizer 200 / viaIR=false / Cancun.
 */
const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.26',
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
      viaIR: false,
      evmVersion: 'cancun',
      outputSelection: {
        '*': {
          '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'storageLayout'],
        },
      },
    },
  },
  networks: {
    hardhat: hardhatNetwork(),
    localhost: {
      url: 'http://127.0.0.1:8545',
    },
    sepolia: {
      chainId: 11155111,
      url: sepoliaRpcUrl(),
      accounts: sepoliaAccounts(),
    },
  },
  mocha: {
    timeout: 120_000,
  },
  typechain: {
    outDir: 'types/generated',
    target: 'ethers-v6',
  },
};

export default config;
