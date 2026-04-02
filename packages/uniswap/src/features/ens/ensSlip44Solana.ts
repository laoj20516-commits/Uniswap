import bs58 from 'bs58'
import { type Hex, hexToBytes, isHex } from 'viem'

/** SLIP-0044 coin type for Solana in ENS `addr(node, coinType)`. */
export const SLIP44_SOLANA_ENS_COIN_TYPE = 501

/**
 * ENS resolver returns ed25519 public key bytes (typically 32) for coin type 501.
 * Decoded as variable-length `Hex` (see `getEnsAddrDecodedHex`), not a 20-byte EVM `Address`.
 */
export function ensResolved501BytesHexToSolanaBase58(maybeHex: Hex | string): string | null {
  const raw = maybeHex.trim()
  if (!raw || raw === '0x') {
    return null
  }
  const hex: Hex = isHex(raw) ? raw : (`0x${raw.replace(/^0x/i, '')}` as Hex)
  try {
    const bytes = hexToBytes(hex)
    if (bytes.length === 0) {
      return null
    }
    // Solana on-chain / wallet tooling expect 32-byte ed25519 pubkeys for standard accounts.
    if (bytes.length !== 32) {
      return null
    }
    return bs58.encode(bytes)
  } catch {
    return null
  }
}
