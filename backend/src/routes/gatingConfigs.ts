/**
 * Dynamic Configs Configuration
 *
 * This file mirrors the frontend configs.ts to ensure consistency
 * between frontend and backend dynamic config definitions.
 *
 * Source: packages/uniswap/src/features/gating/configs.ts
 */

import { TRUSTED_CHROME_EXTENSION_CORS_IDS } from '../utils/devNetworkAccess.js'
import { parseSafe } from '../types/scalars.js'

/**
 * Dynamic config names enum
 * Must match the enum in packages/uniswap/src/features/gating/configs.ts
 */
export enum DynamicConfigs {
  // Shared
  Swap = 'swap_config',
  NetworkRequests = 'network_requests',
  Chains = 'chains',
  QuickSelectExcludedTokens = 'quick_select_excluded_tokens',

  // Wallet
  HomeScreenExploreTokens = 'home_screen_explore_tokens',
  ForceUpgrade = 'force_upgrade',
  OnDeviceRecovery = 'on_device_recovery',
  UwuLink = 'uwulink_config',
  GasStrategies = 'gas_strategy',
  DatadogSessionSampleRate = 'datadog_session_sample_rate',
  DatadogIgnoredErrors = 'datadog_ignored_errors',
  EmbeddedWalletConfig = 'embedded_wallet_config',

  // Web
  AstroChain = 'astro_chain',
  BlockedNftCollections = 'blocked_nft_collections',
  ExternallyConnectableExtension = 'externally_connectable_extension',
  LPConfig = 'lp_config',
  /** EIP-7702 delegates that reject raw Permit2 ECDSA. Default empty; override via env. */
  Permit2MismatchDelegates = 'permit2_mismatch_delegates',
}

/**
 * Default values for dynamic configs
 * These can be overridden via environment variables
 * Format: DYNAMIC_CONFIG_<CONFIG_NAME>_<KEY>=value
 * Example: DYNAMIC_CONFIG_SWAP_CONFIG_AVERAGEL1BLOCKTIMEMS=12000
 */
const DEFAULT_DYNAMIC_CONFIGS: Record<string, Record<string, unknown>> = {
  [DynamicConfigs.Swap]: {
    // 与 packages/uniswap/src/features/gas/useMaxAmountSpend.ts 中的 defaultAmount 完全匹配
    averageL1BlockTimeMs: 12000,
    averageL2BlockTimeMs: 2000,
    tradingApiSwapRequestMs: 30000,
    monadPollingIntervalMs: 5000,
    minAutoSlippageToleranceL2: 0.5,
    // MinGasAmount: 前端用作 multiplier（10^14 * multiplier），须为 number
    ethSwapMinGasAmount: 20, // .002 ETH
    ethSendMinGasAmount: 150, // .015 ETH
    polygonSwapMinGasAmount: 75, // .0075 MATIC
    polygonSendMinGasAmount: 600, // .06 MATIC
    avalancheSwapMinGasAmount: 25, // .0025 AVAX
    avalancheSendMinGasAmount: 200, // .02 AVAX
    celoSwapMinGasAmount: 13, // .0013 CELO
    celoSendMinGasAmount: 100, // .01 CELO
    monSwapMinGasAmount: 20,
    monSendMinGasAmount: 150,
    genericL2SwapMinGasAmount: 1, // .0001 ETH
    genericL2SendMinGasAmount: 8, // .0008 ETH
    lowBalanceWarningGasPercentage: 100, // 与 useLowBalanceWarningGasPercentage 默认值一致
  },
  [DynamicConfigs.NetworkRequests]: {
    balanceMaxRefetchAttempts: 3,
  },
  [DynamicConfigs.Chains]: {
    orderedChainIds: [],
    newChainIds: [],
  },
  [DynamicConfigs.QuickSelectExcludedTokens]: {
    excludedTokens: [
      { chainId: 1995, address: '0x588ce4f028d8e7b53b687865d6a67b3a54c75518' }, // USDT on Unichain (WEB-6284)
    ],
  },
  [DynamicConfigs.HomeScreenExploreTokens]: {
    ethChainId: 1,
    tokens: [],
  },
  [DynamicConfigs.ForceUpgrade]: {
    status: 'not-required',
    translations: {},
  },
  [DynamicConfigs.OnDeviceRecovery]: {
    appLoadingTimeoutMs: 30000,
    maxMnemonicsToLoad: 100,
  },
  [DynamicConfigs.UwuLink]: {
    allowlist: {
      contracts: [],
      tokenRecipients: [],
    },
  },
  [DynamicConfigs.GasStrategies]: {
    strategies: [],
  },
  [DynamicConfigs.DatadogSessionSampleRate]: {
    rate: 1.0,
  },
  [DynamicConfigs.DatadogIgnoredErrors]: {
    errors: [],
  },
  [DynamicConfigs.EmbeddedWalletConfig]: {
    // Local Statsig / UNITAGS path: Extension popup opens this origin for passkey import
    baseUrl: 'http://localhost:3000',
  },
  [DynamicConfigs.AstroChain]: {
    url: '',
  },
  [DynamicConfigs.BlockedNftCollections]: {
    blocklistedCollections: [],
  },
  [DynamicConfigs.ExternallyConnectableExtension]: {
    extensionId: TRUSTED_CHROME_EXTENSION_CORS_IDS.local,
  },
  [DynamicConfigs.LPConfig]: {
    defaultSlippage: 0.5,
    v4SlippageOverride: 0.5,
  },
  // Default [] matches frontend fail-closed. Override (JSON array):
  // DYNAMIC_CONFIG_PERMIT2_MISMATCH_DELEGATES_DELEGATEADDRESSES=["0x69007702764179f14f51cdce752f4f775d74e139"]
  [DynamicConfigs.Permit2MismatchDelegates]: {
    delegateAddresses: [],
  },
}

// Cache for dynamic config values
const dynamicConfigCache = new Map<string, Record<string, unknown>>()

/**
 * Load dynamic config overrides from environment variables
 * Format: DYNAMIC_CONFIG_<CONFIG_NAME>_<KEY>=value
 * Example: DYNAMIC_CONFIG_SWAP_CONFIG_AVERAGEL1BLOCKTIMEMS=12000
 */
function loadDynamicConfigOverrides(): Record<string, Record<string, unknown>> {
  const overrides: Record<string, Record<string, unknown>> = {}

  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('DYNAMIC_CONFIG_')) {
      // Parse: DYNAMIC_CONFIG_<CONFIG_NAME>_<KEY>=value
      const parts = key.replace('DYNAMIC_CONFIG_', '').split('_')
      if (parts.length >= 2) {
        // Reconstruct config name (may contain underscores)
        // Find the last part which should be the key
        const lastPart = parts[parts.length - 1]
        const configNameParts = parts.slice(0, -1)
        const configName = configNameParts.join('_').toLowerCase()

        if (!overrides[configName]) {
          overrides[configName] = {}
        }

        // Try to parse as JSON first (RFC 8259), fallback to string
        let parsedValue: unknown = value
        const jsonParsed = parseSafe(value || '')
        if (jsonParsed !== null) {
          parsedValue = jsonParsed
        } else {
          // Not JSON, use as string or try to parse as number/boolean
          if (value === 'true') {parsedValue = true}
          else if (value === 'false') {parsedValue = false}
          else if (!isNaN(Number(value))) {parsedValue = Number(value)}
          else {parsedValue = value}
        }

        overrides[configName][lastPart.toLowerCase()] = parsedValue
      }
    }
  }

  return canonicalizeOverrideKeys(overrides)
}

/**
 * Env keys are parsed as lowercase (`DELEGATEADDRESSES` → `delegateaddresses`).
 * Map them onto the camelCase keys used by DEFAULT_DYNAMIC_CONFIGS / the web client.
 */
function canonicalizeOverrideKeys(
  overrides: Record<string, Record<string, unknown>>,
): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {}
  for (const [configName, override] of Object.entries(overrides)) {
    const defaults = DEFAULT_DYNAMIC_CONFIGS[configName]
    if (!defaults) {
      result[configName] = override
      continue
    }
    const lowerToCanonical = Object.fromEntries(
      Object.keys(defaults).map((k) => [k.toLowerCase(), k]),
    )
    const mapped: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(override)) {
      mapped[lowerToCanonical[key.toLowerCase()] ?? key] = value
    }
    result[configName] = mapped
  }
  return result
}

function normalizePermit2MismatchDelegates(config: Record<string, unknown>): Record<string, unknown> {
  const raw = config.delegateAddresses
  if (!Array.isArray(raw)) {
    return { ...config, delegateAddresses: [] }
  }
  return {
    ...config,
    delegateAddresses: raw.filter((item): item is string => typeof item === 'string' && item.trim() !== ''),
  }
}

let dynamicConfigOverrides = loadDynamicConfigOverrides()

/**
 * Get dynamic config value
 * Priority: Environment Variable Override > DEFAULT_DYNAMIC_CONFIGS > empty object
 * @param configName - Dynamic config name (e.g., 'swap_config', 'network_requests')
 * @returns Config value object
 */
export function getDynamicConfigValue(configName: string): Record<string, unknown> {
  // Check cache first
  if (dynamicConfigCache.has(configName)) {
    return dynamicConfigCache.get(configName)!
  }

  let value: Record<string, unknown>

  // Check environment variable override first (highest priority)
  if (configName in dynamicConfigOverrides) {
    // Merge with default if exists
    const defaultConfig = DEFAULT_DYNAMIC_CONFIGS[configName] || {}
    value = { ...defaultConfig, ...dynamicConfigOverrides[configName] }
  }
  // Check default values
  else if (configName in DEFAULT_DYNAMIC_CONFIGS) {
    value = { ...DEFAULT_DYNAMIC_CONFIGS[configName] }
  }
  // Default to empty object for unknown configs
  else {
    value = {}
  }

  // Ensure numeric fields stay as number (Statsig SDK typed getters)
  const normalized = ensureNumericConfigValues(configName, value)
  const result =
    configName === DynamicConfigs.Permit2MismatchDelegates
      ? normalizePermit2MismatchDelegates(normalized)
      : normalized

  // Cache the result
  dynamicConfigCache.set(configName, result)
  return result
}

/**
 * Keys that must be number type - 前端 useDynamicConfigValue 对 defaultValue 为 number 的字段会触发 Statsig 类型检查
 */
const NUMERIC_KEYS: Record<string, string[]> = {
  swap_config: [
    'averageL1BlockTimeMs',
    'averageL2BlockTimeMs',
    'tradingApiSwapRequestMs',
    'monadPollingIntervalMs',
    'minAutoSlippageToleranceL2',
    'ethSwapMinGasAmount',
    'ethSendMinGasAmount',
    'polygonSwapMinGasAmount',
    'polygonSendMinGasAmount',
    'avalancheSwapMinGasAmount',
    'avalancheSendMinGasAmount',
    'celoSwapMinGasAmount',
    'celoSendMinGasAmount',
    'monSwapMinGasAmount',
    'monSendMinGasAmount',
    'genericL2SwapMinGasAmount',
    'genericL2SendMinGasAmount',
    'lowBalanceWarningGasPercentage',
  ],
  network_requests: ['balanceMaxRefetchAttempts'],
  on_device_recovery: ['appLoadingTimeoutMs', 'maxMnemonicsToLoad'],
  datadog_session_sample_rate: ['rate'],
  home_screen_explore_tokens: ['ethChainId'],
  lp_config: ['defaultSlippage', 'v4SlippageOverride'],
}

function ensureNumericConfigValues(configName: string, config: Record<string, unknown>): Record<string, unknown> {
  const keys = NUMERIC_KEYS[configName]
  if (!keys?.length) {return config}

  const result = { ...config }
  for (const key of keys) {
    if (key in result) {
      const val = result[key]
      if (typeof val === 'string' && !Number.isNaN(Number(val))) {
        result[key] = Number(val)
      }
    }
  }
  return result
}

/**
 * Get all dynamic configs
 * @returns Record of all dynamic config names to their values
 */
export function getAllDynamicConfigs(): Record<string, Record<string, unknown>> {
  const configs: Record<string, Record<string, unknown>> = {}

  // Get all config names from enum
  for (const configName of Object.values(DynamicConfigs)) {
    configs[configName] = getDynamicConfigValue(configName)
  }

  return configs
}

/**
 * Clear dynamic config cache (useful for testing or when overrides change)
 */
export function clearDynamicConfigCache(): void {
  dynamicConfigCache.clear()
}

/**
 * Reload dynamic config overrides from environment variables
 */
export function reloadDynamicConfigOverrides(): void {
  clearDynamicConfigCache()
  dynamicConfigOverrides = loadDynamicConfigOverrides()
}

/**
 * Get all dynamic config names
 * @returns Array of all dynamic config names
 */
export function getAllDynamicConfigNames(): string[] {
  return Object.values(DynamicConfigs)
}

