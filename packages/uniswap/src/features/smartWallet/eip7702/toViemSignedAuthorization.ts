import type { SignedAuthorization } from 'uniswap/src/features/smartWallet/eip7702/signedAuthorizationTypes'
import type {
  SignedAuthorizationList,
  SignedAuthorization as ViemSignedAuthorization,
} from 'viem/experimental'

/**
 * Maps a wallet/RPC-normalized authorization (`address` = delegate contract) to viem's
 * EIP-7702 {@link ViemSignedAuthorization} (`contractAddress`) for `sendTransaction({ type: 'eip7702' })`.
 */
export function toViemSignedAuthorization(signed: SignedAuthorization): ViemSignedAuthorization {
  const base: ViemSignedAuthorization = {
    contractAddress: signed.address,
    chainId: signed.chainId,
    nonce: signed.nonce,
    r: signed.r,
    s: signed.s,
    yParity: signed.yParity,
  }
  if (signed.v === undefined) {
    return base
  }
  return {
    ...base,
    v: typeof signed.v === 'bigint' ? signed.v : BigInt(signed.v),
  }
}

export function toViemSignedAuthorizationList(
  authorizationList: readonly SignedAuthorization[],
): SignedAuthorizationList {
  return authorizationList.map(toViemSignedAuthorization)
}
