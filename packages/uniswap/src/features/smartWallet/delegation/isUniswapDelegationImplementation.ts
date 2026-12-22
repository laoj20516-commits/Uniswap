import { UNISWAP_DELEGATION_ADDRESS } from 'uniswap/src/constants/addresses'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'

/** True when Redux holds a Uniswap delegation implementation for the chain. */
export function isUniswapDelegationImplementation(
  delegateImplementationAddress: string | undefined,
): boolean {
  if (!delegateImplementationAddress) {
    return false
  }
  return areAddressesEqual(delegateImplementationAddress as Address, UNISWAP_DELEGATION_ADDRESS)
}
