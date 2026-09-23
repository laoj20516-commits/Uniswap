/**
 * Hardhat / deploy-addresses/*.json basename → chainId.
 * Aligns with forge-std StdChains in lib/forge-std and @uniswap/universal-router-sdk CHAIN_CONFIGS.
 */
module.exports.DEPLOY_NETWORK_TO_CHAIN_ID = {
  mainnet: 1,
  goerli: 5,
  sepolia: 11155111,
  polygon: 137,
  'polygon-mumbai': 80001,
  optimism: 10,
  'optimism-goerli': 420,
  'op-sepolia': 11155420,
  base: 8453,
  'base-goerli': 84531,
  'base-sepolia': 84532,
  arbitrum: 42161,
  'arbitrum-goerli': 421613,
  avalanche: 43114,
  bsc: 56,
  celo: 42220,
  'celo-alfajores': 44787,
  blast: 81457,
  zora: 7777777,
  worldchain: 480,
  unichain: 130,
  'unichain-sepolia': 1301,
  soneium: 1868,
  ink: 57073,
  linea: 59144,
    monad: 143,
  xlayer: 196,
}
