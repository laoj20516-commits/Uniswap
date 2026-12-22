import { Token } from '@laotl5342/sdk-core'
import { FeeAmount } from '../constants.js'
import { computePoolAddress } from './computePoolAddress.js'

describe('computePoolAddress', () => {
  it('should encode Solana base58 mints without throwing', () => {
    const wsol = new Token(
      101,
      'So11111111111111111111111111111111111111112',
      9,
      'WSOL',
      'Wrapped SOL',
      true,
    )
    const usdc = new Token(
      101,
      'EPjFWdd5AufqSSqeM2q8j6S1hF5GkR4p6P4wLhM7PthU',
      6,
      'USDC',
      'USD Coin',
      true,
    )

    expect(() =>
      computePoolAddress({
        factoryAddress: '0x1F98431c8aD98523631AE4a59f267346ea31F984',
        tokenA: wsol,
        tokenB: usdc,
        fee: FeeAmount.HIGH,
      }),
    ).not.toThrow()
  })
})
