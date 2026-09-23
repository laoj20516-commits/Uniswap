import type { SignedAuthorization } from 'uniswap/src/features/smartWallet/eip7702/signedAuthorizationTypes'

/** Wire format for extension / dapp `SignAuthorizationResponse` (yParity required). */
export type SignedAuthorizationResponsePayload = {
  chainId: number
  address: `0x${string}`
  nonce: number
  r: string
  s: string
  yParity: number
}

export function toSignedAuthorizationResponsePayload(
  signed: SignedAuthorization,
): SignedAuthorizationResponsePayload {
  const yParity =
    typeof signed.yParity === 'number'
      ? signed.yParity
      : typeof signed.v === 'bigint'
      ? Number(signed.v % 2n)
      : 0

  return {
    chainId: signed.chainId,
    address: signed.address,
    nonce: signed.nonce,
    r: signed.r,
    s: signed.s,
    yParity,
  }
}
