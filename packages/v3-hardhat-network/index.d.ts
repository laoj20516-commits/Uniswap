/** EIP-7825 (Osaka / Fusaka): per-transaction gas limit cap = 2^24. */
export declare const EIP7825_TX_GAS_CAP: 16_777_216

/** Shared Hardhat `networks.hardhat` fragment (mainnet Osaka + EIP-170). */
export declare const v3HardhatNetwork: {
  readonly allowUnlimitedContractSize: false
  readonly hardfork: 'osaka'
}
