/** EIP-7825 (Osaka / Fusaka): per-transaction gas limit cap = 2^24. */
import { EIP7825_TX_GAS_CAP } from '@uniswap/v3-hardhat-network'

export { EIP7825_TX_GAS_CAP }

/** Ethers call overrides that stay within the mainnet Osaka tx gas cap. */
export const eip7825GasOverrides = { gasLimit: EIP7825_TX_GAS_CAP } as const
