// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { CurrencyAmount, ChainId as UniswapSDKChainId } from '@uniswap/sdk-core'
import { ETH_LOGO, SONEIUM_LOGO } from 'ui/src/assets'
import { config } from 'uniswap/src/config'
import { USDC_SONEIUM } from 'uniswap/src/constants/tokens'
import { Chain as BackendChainId } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { DEFAULT_RETRY_OPTIONS, getQuicknodeEndpointUrl } from 'uniswap/src/features/chains/evm/rpc'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
import {
  GqlChainId,
  NetworkLayer,
  RPCType,
  UniverseChainId,
  UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/events'
import { isInterface } from 'utilities/src/platform'
import { soneium } from 'wagmi/chains'

export const SONEIUM_CHAIN_INFO = {
  ...soneium,
  id: UniverseChainId.Soneium,
  sdkId: UniswapSDKChainId.SONEIUM,
  assetRepoNetworkName: 'soneium',
  backendChain: {
    chain: BackendChainId.Soneium as GqlChainId,
    backendSupported: true,
    isSecondaryChain: false,
    nativeTokenBackendAddress: undefined,
  },
  blockPerMainnetEpochForChainId: 6,
  blockWaitMsBeforeWarning: isInterface ? 1500000 : 1200000,
  bridge: 'https://superbridge.app/soneium',
  docs: 'https://docs.soneium.org/',
  elementName: ElementName.ChainSoneium,
  explorer: {
    name: 'Blockscout',
    url: 'https://soneium.blockscout.com/',
  },
  helpCenterUrl: undefined,
  infoLink: 'https://app.uniswap.org/explore/tokens/soneium',
  infuraPrefix: undefined,
  interfaceName: 'soneium',
  label: 'Soneium',
  logo: SONEIUM_LOGO,
  nativeCurrency: {
    name: 'Soneium ETH',
    symbol: 'ETH',
    decimals: 18,
    address: DEFAULT_NATIVE_ADDRESS,
    logo: ETH_LOGO,
  },
  networkLayer: NetworkLayer.L2,
  pendingTransactionsRetryOptions: DEFAULT_RETRY_OPTIONS,
  rpcUrls: {
    // Public：QuickNode 已支持 Soneium；未配置 NAME/TOKEN 时回退 Alchemy（与 Interface 一致）
    [RPCType.Public]: {
      http: [
        getQuicknodeEndpointUrl(UniverseChainId.Soneium) ||
          `https://soneium-mainnet.g.alchemy.com/v2/${config.alchemyApiKey}`,
      ],
    },
    [RPCType.Default]: { http: ['https://rpc.soneium.org'] },
    [RPCType.Interface]: {
      http: [`https://soneium-mainnet.g.alchemy.com/v2/${config.alchemyApiKey}`],
    },
  },
  spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC_SONEIUM, 10_000e6),
  stablecoins: [USDC_SONEIUM],
  statusPage: 'https://status.soneium.org/',
  supportsInterfaceClientSideRouting: true,
  supportsGasEstimates: true,
  supportsV4: true,
  urlParam: 'soneium',
  wrappedNativeCurrency: {
    name: 'Wrapped Ether',
    symbol: 'WETH',
    decimals: 18,
    address: '0x4200000000000000000000000000000000000006',
  },
} as const satisfies UniverseChainInfo
