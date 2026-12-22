/**
 * Parity: uniswap re-export resolves to the same canonical implementation as utilities.
 */
import { normalizeTokenLogoUrl as fromUniswapBarrel } from 'uniswap/src/utils/normalizeTokenLogoUrl'
import { normalizeTokenLogoUrl as fromUtilities } from 'utilities/src/tokens/tokenLogoUrl'

describe('normalizeTokenLogoUrl (uniswap re-export parity)', () => {
  it('should match utilities implementation for placeholders, assets URLs, and loopback paths', () => {
    const samples = [
      undefined,
      null,
      '',
      '/web/token-logos/logo.png',
      '/web/token-icons.s3.amazonaws.com/logo.png',
      'https://127.0.0.1:3000/web/token-logos/logo.png',
      'https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png',
      '/web/token-logos/1_0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48.png',
      'https://localhost:3000/web/token-icons.s3.amazonaws.com/eth.png',
      'ETH',
      'USDC',
    ] as const

    for (const sample of samples) {
      expect(fromUniswapBarrel(sample)).toBe(fromUtilities(sample))
    }
  })
})
