import type { FlashbotsAuthSigner } from 'uniswap/src/features/providers/FlashbotsRpcProvider'

const DEFAULT_TEST_ADDRESS = '0xF570F45f598fD48AF83FABD692629a2caFe899ec'
const DEFAULT_SIGNATURE = '0xsignature'

/** Minimal signer for Flashbots RPC tests (`getAddress` + `signMessage` only). */
export function createMockFlashbotsSigner(overrides?: {
  address?: string
  signature?: string
  getAddress?: jest.Mock
  signMessage?: jest.Mock
}): FlashbotsAuthSigner {
  return {
    getAddress:
      overrides?.getAddress ??
      jest.fn().mockResolvedValue(overrides?.address ?? DEFAULT_TEST_ADDRESS),
    signMessage:
      overrides?.signMessage ??
      jest.fn().mockResolvedValue(overrides?.signature ?? DEFAULT_SIGNATURE),
  }
}
