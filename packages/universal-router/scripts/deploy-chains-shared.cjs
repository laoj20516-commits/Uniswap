/**
 * Single source of truth: discover deploy chains from script/deployParameters/Deploy*.s.sol.
 * Used by forge-deploy-chain.cjs, list-forge-deploy-chains.cjs, sync-deploy-scripts.mjs.
 */

const fs = require('fs')
const path = require('path')

const PACKAGE_ROOT = path.resolve(__dirname, '..')
const DEPLOY_PARAMS_DIR = path.join(PACKAGE_ROOT, 'script', 'deployParameters')

/** Deploy{Suffix}.s.sol suffix (PascalCase) -> CLI kebab-case chain key */
const SUFFIX_TO_CHAIN_KEY = {
  OPSepolia: 'op-sepolia',
  UnichainSepolia: 'unichain-sepolia',
  ArbitrumGoerli: 'arbitrum-goerli',
  OptimismGoerli: 'optimism-goerli',
  PolygonMumbai: 'polygon-mumbai',
  BaseGoerli: 'base-goerli',
  BaseSepolia: 'base-sepolia',
  CeloAlfajores: 'celo-alfajores',
  XLayer: 'xlayer',
  BSC: 'bsc',
}

const FOUNDRY_RPC_ALIASES = {
  sepolia: 'sepolia',
  'unichain-sepolia': 'unichain_sepolia',
  'base-sepolia': 'base_sepolia',
  'op-sepolia': 'op_sepolia',
  linea: 'linea',
  monad: 'monad',
  xlayer: 'xlayer',
}

const INFURA_HOST_BY_CHAIN = {
  mainnet: 'mainnet',
  goerli: 'goerli',
  sepolia: 'sepolia',
  polygon: 'polygon-mainnet',
  'polygon-mumbai': 'polygon-mumbai',
  arbitrum: 'arbitrum-mainnet',
  'arbitrum-goerli': 'arbitrum-goerli',
  optimism: 'optimism-mainnet',
  'optimism-goerli': 'optimism-goerli',
  avalanche: 'avalanche-mainnet',
  base: 'base-mainnet',
  'base-goerli': 'base-goerli',
  'base-sepolia': 'base-sepolia',
}

function pascalSuffixToChainKey(suffix) {
  if (SUFFIX_TO_CHAIN_KEY[suffix]) return SUFFIX_TO_CHAIN_KEY[suffix]
  return suffix
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
    .toLowerCase()
}

/**
 * @returns {{ chainKey: string, contract: string, file: string }[]}
 */
function discoverDeployChains() {
  if (!fs.existsSync(DEPLOY_PARAMS_DIR)) {
    throw new Error(`Missing deploy parameters dir: ${DEPLOY_PARAMS_DIR}`)
  }

  return fs
    .readdirSync(DEPLOY_PARAMS_DIR)
    .filter((name) => name.startsWith('Deploy') && name.endsWith('.s.sol'))
    .map((file) => {
      const contract = file.replace(/\.s\.sol$/, '')
      const suffix = contract.slice('Deploy'.length)
      const chainKey = pascalSuffixToChainKey(suffix)
      return { chainKey, contract, file }
    })
    .sort((a, b) => a.chainKey.localeCompare(b.chainKey))
}

/** @returns {Record<string, string>} chainKey -> DeployContractName */
function buildChainsMap(entries = discoverDeployChains()) {
  return Object.fromEntries(entries.map((e) => [e.chainKey, e.contract]))
}

function chainKeyToRpcEnvVar(chainKey) {
  return `${chainKey.replace(/-/g, '_').toUpperCase()}_RPC_URL`
}

function resolveInfuraKey() {
  return (
    process.env.INFURA_API_KEY ||
    process.env.INFURA_KEY ||
    process.env.REACT_APP_INFURA_KEY ||
    ''
  )
}

function resolveRpcUrl(chainKey) {
  const envVar = chainKeyToRpcEnvVar(chainKey)
  if (process.env[envVar]) return process.env[envVar]

  const infura = resolveInfuraKey()
  const host = INFURA_HOST_BY_CHAIN[chainKey]
  if (infura && host) {
    return `https://${host}.infura.io/v3/${infura}`
  }

  return FOUNDRY_RPC_ALIASES[chainKey] ?? null
}

module.exports = {
  PACKAGE_ROOT,
  DEPLOY_PARAMS_DIR,
  SUFFIX_TO_CHAIN_KEY,
  FOUNDRY_RPC_ALIASES,
  INFURA_HOST_BY_CHAIN,
  discoverDeployChains,
  buildChainsMap,
  pascalSuffixToChainKey,
  chainKeyToRpcEnvVar,
  resolveInfuraKey,
  resolveRpcUrl,
}
