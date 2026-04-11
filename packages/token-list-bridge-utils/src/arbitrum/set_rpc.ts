import { ChainId } from '../constants/chainId.js'
import { loadMonorepoEnvDefaultsFromDisk } from '../loadMonorepoEnvDefaults.js'
import { getRpcUrl } from '../utils.js'

loadMonorepoEnvDefaultsFromDisk()

// MAINNET_RPC is required for arb-sdk (L1 provider). Fallback: getRpcUrl(ChainId.MAINNET) when not set in .env.defaults
process.env.MAINNET_RPC ??= getRpcUrl(ChainId.MAINNET)
