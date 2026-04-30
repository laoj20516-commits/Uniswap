import { providers as ethersProviders } from 'ethers/lib/ethers'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { RPCType, UniverseChainId } from 'uniswap/src/features/chains/types'
import { Experiments, PrivateRpcProperties } from 'uniswap/src/features/gating/experiments'
import { getExperimentValue } from 'uniswap/src/features/gating/hooks'
import {
  FLASHBOTS_DEFAULT_REFUND_PERCENT,
  type FlashbotsProtectRpcOptions,
  FlashbotsRpcProvider,
  SignerInfo,
} from 'uniswap/src/features/providers/FlashbotsRpcProvider'
import { parseFlashbotsMevRefundsFromStatsigValue } from 'uniswap/src/features/providers/flashbotsProtectStatsig'
import { getOrderedJsonRpcHttpUrls, isBackendRpcProxyEnabled } from 'uniswap/src/features/providers/rpcUrls'
import { getLogger } from 'utilities/src/logger/logger'

export const DEFAULT_FLASHBOTS_ENABLED = true

function isBrowserRuntime(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function isFlashbotsMevRefundsStatsigRaw(x: unknown): x is string | unknown[] {
  return typeof x === 'string' || Array.isArray(x)
}

// Should use ProviderManager for provider access unless being accessed outside of ProviderManagerContext (e.g., Apollo initialization)
/**
 * @param flashbotsProtectOptions - Only used on **Ethereum Mainnet + private RPC** when Flashbots Protect is enabled.
 *   Production defaults (Statsig `private_rpc` experiment): {@link PrivateRpcProperties.FlashbotsReadRpcUrl},
 *   {@link PrivateRpcProperties.FlashbotsMevRefundsJson}. Those merge with this argument; explicit `readRpcUrl` /
 *   `refunds` here override experiment values. When `refunds` is omitted, experiment JSON may supply MEV splits;
 *   when `refunds` is `[]`, legacy single `refund` (signer + {@link PrivateRpcProperties.RefundPercent}) is used.
 */
export function createEthersProvider(
  chainId: UniverseChainId,
  rpcType: RPCType = RPCType.Public,
  signerInfo?: SignerInfo,
  flashbotsProtectOptions?: FlashbotsProtectRpcOptions,
): ethersProviders.JsonRpcProvider | null {
  try {
    if (rpcType === RPCType.Private) {
      const privateRPCUrl = getChainInfo(chainId).rpcUrls?.[RPCType.Private]?.http[0]
      if (!privateRPCUrl) {
        throw new Error(`No private RPC available for chain ${chainId}`)
      }

      const flashbotsEnabled = getExperimentValue<Experiments.PrivateRpc, PrivateRpcProperties, boolean>(
        Experiments.PrivateRpc,
        PrivateRpcProperties.FlashbotsEnabled,
        DEFAULT_FLASHBOTS_ENABLED,
      )

      if (chainId === UniverseChainId.Mainnet && flashbotsEnabled) {
        const flashbotsRefundPercent = getExperimentValue<Experiments.PrivateRpc, PrivateRpcProperties, number>(
          Experiments.PrivateRpc,
          PrivateRpcProperties.RefundPercent,
          FLASHBOTS_DEFAULT_REFUND_PERCENT,
        )

        const experimentReadUrl = getExperimentValue<Experiments.PrivateRpc, PrivateRpcProperties, string>(
          Experiments.PrivateRpc,
          'flashbots_read_rpc_url' as PrivateRpcProperties,
          '',
        )
        const refundsRaw = getExperimentValue<
          Experiments.PrivateRpc,
          PrivateRpcProperties,
          string | unknown[]
        >(
          Experiments.PrivateRpc,
          'flashbots_mev_refunds_json' as PrivateRpcProperties,
          '',
          isFlashbotsMevRefundsStatsigRaw,
        )
        const experimentRefunds = parseFlashbotsMevRefundsFromStatsigValue(refundsRaw)

        const readRpcUrl =
          flashbotsProtectOptions?.readRpcUrl ??
          (experimentReadUrl.trim() !== '' ? experimentReadUrl.trim() : privateRPCUrl)

        const mergedProtect: FlashbotsProtectRpcOptions = {
          ...flashbotsProtectOptions,
          readRpcUrl,
        }

        if (flashbotsProtectOptions?.refunds !== undefined) {
          mergedProtect.refunds =
            flashbotsProtectOptions.refunds.length > 0 ? flashbotsProtectOptions.refunds : undefined
        } else if (experimentRefunds?.length) {
          mergedProtect.refunds = experimentRefunds
        }

        return new FlashbotsRpcProvider(signerInfo, flashbotsRefundPercent, mergedProtect)
      }

      return new ethersProviders.JsonRpcProvider(privateRPCUrl)
    }

    const preferBackendProxy = isBrowserRuntime() && isBackendRpcProxyEnabled()
    const urls = getOrderedJsonRpcHttpUrls(chainId, preferBackendProxy)
    for (const url of urls) {
      if (url) {
        return new ethersProviders.JsonRpcProvider(url)
      }
    }
    throw new Error(`No public RPC available for chain ${chainId}`)
  } catch (error) {
    getLogger().error(error, {
      tags: { file: 'createEthersProvider', function: 'createProvider' },
      extra: { chainId },
    })
    return null
  }
}
