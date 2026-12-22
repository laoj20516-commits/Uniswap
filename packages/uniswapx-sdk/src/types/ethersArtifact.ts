import type { JsonFragment } from "@ethersproject/abi";

/**
 * Minimal Hardhat / Foundry-style contract artifact JSON (same shape as `abis/MockERC20.json` in this package).
 * Only `abi` is consumed; typings follow ethers {@link JsonFragment} for JSON ABI entries.
 */
export type EthersContractArtifact = {
  readonly abi: readonly JsonFragment[];
};
