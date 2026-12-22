/** Minimal wagmi chain stubs for Cloud Functions Jest loading `chainInfo.ts` (avoids full viem dist graph). */
const stubChain = {
  id: 1,
  name: 'Stub',
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: ['http://127.0.0.1:8545'] } },
}

module.exports = {
  arbitrum: { ...stubChain, id: 42161, name: 'Arbitrum' },
  avalanche: { ...stubChain, id: 43114, name: 'Avalanche' },
  base: { ...stubChain, id: 8453, name: 'Base' },
  blast: { ...stubChain, id: 81457, name: 'Blast' },
  bsc: { ...stubChain, id: 56, name: 'BSC' },
  celo: { ...stubChain, id: 42220, name: 'Celo' },
  mainnet: { ...stubChain, id: 1, name: 'Ethereum' },
  optimism: { ...stubChain, id: 10, name: 'Optimism' },
  polygon: { ...stubChain, id: 137, name: 'Polygon' },
  sepolia: { ...stubChain, id: 11155111, name: 'Sepolia' },
  soneium: { ...stubChain, id: 1868, name: 'Soneium' },
  unichain: { ...stubChain, id: 130, name: 'Unichain' },
  unichainSepolia: { ...stubChain, id: 1301, name: 'Unichain Sepolia' },
  zksync: { ...stubChain, id: 324, name: 'zkSync' },
  zora: { ...stubChain, id: 7777777, name: 'Zora' },
}
