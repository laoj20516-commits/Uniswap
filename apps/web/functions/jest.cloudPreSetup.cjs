/* eslint-env node */
/**
 * Runs in Jest `setupFiles` (before test modules load) so `chainInfo.ts` can evaluate without
 * pulling the full wagmi/viem ESM graph into the Node cloud-utils sandbox.
 */
jest.mock('wagmi/chains', () => require('./test-utils/wagmiChainsStub.cjs'))

jest.mock('viem', () => ({
  defineChain: (config) => config,
  getAddress: (address) => address,
  isAddress: (address) => typeof address === 'string' && /^0x[0-9a-fA-F]{40}$/.test(address),
}))

jest.mock('viem/chains', () => ({
  linea: { id: 59144, name: 'Linea' },
  xLayer: { id: 196, name: 'X Layer' },
}))
