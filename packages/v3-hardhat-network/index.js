/**
 * Shared Hardhat `networks.hardhat` for Uniswap V3 packages.
 *
 * Aligns local EVM with Ethereum mainnet execution layer:
 * - hardfork `osaka` (Fusaka / EIP-7607, live since 2025-12-03) — Hardhat 2.28+ default
 * - EIP-170: refuse contracts > 24 576 bytes (`allowUnlimitedContractSize: false`)
 * - EIP-7825: per-tx gas cap 2^24 is enforced by Osaka — callers with large calldata
 *   must pass `gasLimit ≤ EIP7825_TX_GAS_CAP` (ethers estimateGas can exceed the cap)
 *
 * Consumers should spread `v3HardhatNetwork` into `networks.hardhat` and only add package-specific keys.
 */
'use strict'

const EIP7825_TX_GAS_CAP = 16_777_216

const v3HardhatNetwork = {
  allowUnlimitedContractSize: false,
  hardfork: 'osaka',
}

module.exports = {
  EIP7825_TX_GAS_CAP,
  v3HardhatNetwork,
}
