import type { Token as SdkCoreToken } from '@uniswap/sdk-core'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { areAddressesEqual } from 'uniswap/src/utils/addresses'

/** Maps GraphQL `tokens(contracts:)` addresses to sdk-core fixtures (EIP-55 or lowercase). */
export function sdkTokenForUsdcOrWethContract(
  address?: string | null,
  fallback: SdkCoreToken = USDC,
): SdkCoreToken {
  const addr = address as Address | undefined
  if (addr && areAddressesEqual(addr, USDC.address as Address)) {
    return USDC
  }
  if (addr && areAddressesEqual(addr, WETH.address as Address)) {
    return WETH
  }
  return fallback
}
