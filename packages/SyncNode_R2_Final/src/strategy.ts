import type { GasStrategy } from "./types.js";

export interface WalletCapabilities {
  supports4337: boolean;
  existingPermit2Allowance: boolean;
  /** The token implements EIP-2612 and the owner can sign a permit the token will accept. */
  erc2612PermitAvailable: boolean;
}

export interface RuntimeAvailability {
  relayerReady: boolean;
  erc4337Ready: boolean;
}

/**
 * Only strategies where the owner pays no gas. `null` means no sponsored path exists for this
 * owner and token (a plain EOA without ERC-4337 holding a token without EIP-2612):
 * the owner must not be asked to send a transaction instead.
 *
 * ERC-4337 smart accounts come
 * first: one sponsored account batch sets every allowance, with no Permit2 signature.
 */
export function selectGasStrategy(wallet: WalletCapabilities, runtime: RuntimeAvailability): GasStrategy | null {
  if (wallet.supports4337 && runtime.erc4337Ready) return "ERC4337_PAYMASTER";
  if (runtime.relayerReady && wallet.existingPermit2Allowance) return "RELAYER";
  if (runtime.relayerReady && wallet.erc2612PermitAvailable) return "EIP2612_PERMIT";
  return null;
}
