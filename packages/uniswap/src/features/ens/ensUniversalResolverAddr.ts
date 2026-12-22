import type { Client, Hex, Transport } from 'viem'
import type { Chain } from 'viem/chains'
import { getEnsAddress } from 'viem/ens'

export type GetEnsAddrDecodedParams =
  | { name: string; coinType?: undefined }
  | { name: string; coinType: number }

/**
 * ABI-decoded payload from ENS PublicResolver `addr(bytes32)` / `addr(bytes32,uint256)`.
 *
 * **Production:** without `coinType`, the resolver returns an Ethereum `address` (20 bytes).
 * With `coinType` (ENSIP-9 / ENSIP-11 / SLIP-44), the resolver returns `bytes` — often 32 bytes
 * (e.g. Solana 501) — so the hex string can be longer than an EVM `Address`.
 *
 * **viem:** `getEnsAddress` is still typed as `Address | null`; we normalize here to `Hex | null`
 * so app code matches on-chain behavior.
 */
export async function getEnsAddrDecodedHex<chain extends Chain | undefined>(
  client: Client<Transport, chain>,
  params: GetEnsAddrDecodedParams,
): Promise<Hex | null> {
  const decoded =
    params.coinType !== undefined
      ? await getEnsAddress(client, { name: params.name, coinType: params.coinType })
      : await getEnsAddress(client, { name: params.name })

  if (decoded == null) {
    return null
  }
  // viem types omit empty string; treat it as missing if it appears at runtime.
  const asHex = decoded as unknown as string
  if (asHex === '') {
    return null
  }
  return asHex as Hex
}
