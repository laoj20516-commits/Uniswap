/**
 * Minimal `wagmi/chains` stubs for Jest (avoids loading wagmi's pure-ESM `dist/esm` via `require`).
 * Chain `id` values align with @laotl5342/sdk-core `ChainId` / `UniverseChainId`.
 * `chainInfo.ts` spreads these then overrides fields; stubs only need to be plain objects.
 */
'use strict'

function stubChain(chainId) {
  return {
    id: chainId,
    name: 'jest-stub-chain',
    nativeCurrency: { decimals: 18, name: 'Ether', symbol: 'ETH' },
    rpcUrls: { default: { http: ['https://jest.invalid'] } },
  }
}

module.exports = {
  mainnet: stubChain(1),
  arbitrum: stubChain(42161),
  avalanche: stubChain(43114),
  base: stubChain(8453),
  blast: stubChain(81457),
  bsc: stubChain(56),
  celo: stubChain(42220),
  optimism: stubChain(10),
  polygon: stubChain(137),
  sepolia: stubChain(11155111),
  soneium: stubChain(1868),
  unichainSepolia: stubChain(1301),
  zkSync: stubChain(324),
  zora: stubChain(7777777),
}
