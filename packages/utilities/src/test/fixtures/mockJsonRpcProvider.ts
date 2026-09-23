import type { JsonRpcProvider } from '@ethersproject/providers'

/** Minimal `JsonRpcProvider` stub for contract helper unit tests. */
export function createMockJsonRpcProvider(): JsonRpcProvider {
  // @ts-expect-error intentional partial provider — getContract only calls getSigner().
  return {
    getSigner: jest.fn().mockReturnValue({
      connectUnchecked: jest.fn(),
    }),
  }
}
