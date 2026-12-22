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
import { disableNodeHttpGlobalAgentKeepAlive } from 'uniswap/src/features/providers/nodeHttpGlobalAgent'
import {
  getOrderedJsonRpcHttpUrls,
  isBackendRpcProxyEnabled,
} from 'uniswap/src/features/providers/rpcUrls'
import { getLogger } from 'utilities/src/logger/logger'
import { isBrowserDomAvailable } from 'utilities/src/environment'

export const DEFAULT_FLASHBOTS_ENABLED = true

function isFlashbotsMevRefundsStatsigRaw(x: unknown): x is string | unknown[] {
  return typeof x === 'string' || Array.isArray(x)
}

/**
 * Static JSON-RPC/ethers `JsonRpcProvider` from chain config (public/private RPC URLs, Flashbots).
 * **Not** the wagmi wallet path — connected-wallet `Web3Provider` / `JsonRpcSigner` use
 * {@link viemClientToWeb3Provider} / {@link viemClientToJsonRpcSigner} in `viemClientToEthersProject.ts`
 * (`apps/web` `useEthersProvider` / `useEthersSigner`).
 *
 * Use ProviderManager for provider access unless accessed outside ProviderManagerContext (e.g. Apollo init).
 */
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
  // Platform no-op on web/RN; Jest installs Node keep-alive disable via jest-setup → `*.node.ts`.
  disableNodeHttpGlobalAgentKeepAlive()
  try {
    if (rpcType === RPCType.Private) {
      const privateRPCUrl = getChainInfo(chainId).rpcUrls?.[RPCType.Private]?.http[0]
      if (!privateRPCUrl) {
        throw new Error(`No private RPC available for chain ${chainId}`)
      }

      const flashbotsEnabled = getExperimentValue<
        Experiments.PrivateRpc,
        PrivateRpcProperties,
        boolean
      >(Experiments.PrivateRpc, PrivateRpcProperties.FlashbotsEnabled, DEFAULT_FLASHBOTS_ENABLED)

      if (chainId === UniverseChainId.Mainnet && flashbotsEnabled) {
        const flashbotsRefundPercent = getExperimentValue<
          Experiments.PrivateRpc,
          PrivateRpcProperties,
          number
        >(
          Experiments.PrivateRpc,
          PrivateRpcProperties.RefundPercent,
          FLASHBOTS_DEFAULT_REFUND_PERCENT,
        )

        const experimentReadUrl = getExperimentValue<
          Experiments.PrivateRpc,
          PrivateRpcProperties,
          string
        >(Experiments.PrivateRpc, 'flashbots_read_rpc_url' as PrivateRpcProperties, '')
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

        return new FlashbotsRpcProvider(signerInfo, flashbotsRefundPercent, mergedProtect, chainId)
      }

      // StaticJsonRpcProvider: known chainId — no remote detectNetwork / eth_chainId bootstrap.
      return new ethersProviders.StaticJsonRpcProvider(privateRPCUrl, chainId)
    }

    const preferBackendProxy = isBrowserDomAvailable() && isBackendRpcProxyEnabled()
    const urls = getOrderedJsonRpcHttpUrls(chainId, preferBackendProxy)
    for (const url of urls) {
      if (url) {
        return new ethersProviders.StaticJsonRpcProvider(url, chainId)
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
