/// <reference path="./types/hardhat-plugins.d.ts" />
import '@nomicfoundation/hardhat-ethers';
import '@nomicfoundation/hardhat-chai-matchers';
import '@typechain/hardhat';
import type { HardhatUserConfig } from 'hardhat/types/config';

/**
 * Dedicated config for a local fork verification of the V3 Permit2 AllowanceTransfer
 * flow against the CANONICAL Permit2 (real EIP-712 signature verification).
 *
 * Usage (keyless public RPC is fine; forks at latest):
 *   $env:FORK_RPC_URL='https://ethereum-sepolia-rpc.publicnode.com'
 *   $env:FORK_CHAIN_ID='11155111'
 *   npx hardhat test test/fork/permit2-allowance-transfer.test.ts --config hardhat.fork.config.ts
 *
 * Does not touch the shared hardhat.config.ts. No private keys; signatures come from
 * local hardhat signers whose chainId matches FORK_CHAIN_ID so the Permit2 domain lines up.
 */
const forkUrl = process.env.FORK_RPC_URL?.trim();
const forkChainId = Number(process.env.FORK_CHAIN_ID ?? 11155111);

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.26',
    settings: {
      evmVersion: 'cancun',
      optimizer: { enabled: true, runs: 200 },
      outputSelection: {
        '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'storageLayout'] },
      },
    },
  },
  networks: {
    hardhat: forkUrl
      ? {
          chainId: forkChainId,
          hardfork: 'prague',
          forking: { url: forkUrl },
        }
      : {},
  },
  mocha: { timeout: 300_000 },
  typechain: { outDir: 'types/generated', target: 'ethers-v6' },
};

export default config;
