/**
 * Ensures Hardhat plugin module augmentations (hre.viem / ethers) are visible to tsc and the IDE.
 * Import side-effects only — loaded via tsconfig `files` / `include`.
 */
import '@nomicfoundation/hardhat-viem';
import '@nomicfoundation/hardhat-ethers';
