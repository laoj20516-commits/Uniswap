import { Percent, V2_FACTORY_ADDRESSES } from '@laotl5342/sdk-core'
import JSBI from 'jsbi'

/**
 * @deprecated use FACTORY_ADDRESS_MAP instead
 */
export const FACTORY_ADDRESS = '0x5C69bEe701ef814a2B6a3EDD4B1652CB9cc5aA6f'

export const FACTORY_ADDRESS_MAP: { [chainId: number]: string } = V2_FACTORY_ADDRESSES

/** Keccak256 of `@laotl5342/v2-core` pair init bytecode (workspace build). */
export const INIT_CODE_HASH = '0x9a324c204254f01867b5dca15ec56db4e3bb9850e467b8d00ae47c6b88be0d76'

/**
 * Per-chain pair init code hashes for deployed Uniswap V2 factories.
 * Ethereum mainnet matches Universal Router immutables (`DeployMainnet.s.sol`).
 */
export const INIT_CODE_HASH_MAP: { [chainId: number]: string } = {
  1: '0x96e8ac4277198ff8b6f785478aa9a39f403cb768dd02cbee326c3e7da348845f',
}

export const MINIMUM_LIQUIDITY = JSBI.BigInt(1000)

// exports for internal consumption
export const ZERO = JSBI.BigInt(0)
export const ONE = JSBI.BigInt(1)
export const FIVE = JSBI.BigInt(5)
export const _997 = JSBI.BigInt(997)
export const _1000 = JSBI.BigInt(1000)
export const BASIS_POINTS = JSBI.BigInt(10000)

export const ZERO_PERCENT = new Percent(ZERO)
export const ONE_HUNDRED_PERCENT = new Percent(ONE)
