/**
 * Vendored TypeChain `.js` factories are CJS; tests that hit TokenFeeDetector still use this mock
 * unless a full RPC-backed path is required — return ethers BigNumber shapes so `.isZero()` works.
 */
import { BigNumber } from '@ethersproject/bignumber'

jest.mock('../src/types/other/factories/TokenFeeDetector__factory', () => ({
  TokenFeeDetector__factory: {
    connect: () => ({
      callStatic: {
        validate: jest.fn().mockResolvedValue({
          buyFeeBps: BigNumber.from(0),
          sellFeeBps: BigNumber.from(0),
        }),
      },
    }),
  },
}))
