import { ChainId } from '../constants/chainId.js'
import { loadMonorepoEnvDefaultsFromDisk } from '../loadMonorepoEnvDefaults.js'
import { getRpcUrl } from '../utils.js'

loadMonorepoEnvDefaultsFromDisk()

function trimEnv(key: string): string | undefined {
  const value = process.env[key]?.trim()
  return value || undefined
}

// Align with backend getEnvOverrideRpcUrl (mainnet): MAINNET_RPC_URL before legacy MAINNET_RPC (Ankr keys in .env often expire).
process.env.MAINNET_RPC =
  trimEnv('MAINNET_RPC_URL') ||
  trimEnv('REACT_APP_MAINNET_RPC_URL') ||
  trimEnv('ETH_RPC_URL') ||
  trimEnv('RPC_URL_1') ||
  trimEnv('MAINNET_RPC') ||
  trimEnv('REACT_APP_RPC_URL') ||
  getRpcUrl(ChainId.MAINNET)
