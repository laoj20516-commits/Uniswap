// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { CurrencyAmount, ChainId as UniswapSDKChainId } from '@uniswap/sdk-core'
import { ETH_LOGO, ZORA_LOGO } from 'ui/src/assets'
import { USDC_ZORA } from 'uniswap/src/constants/tokens'
import { Chain as BackendChainId } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getQuicknodeEndpointUrl } from 'uniswap/src/features/chains/evm/rpc'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
import {
  GqlChainId,
  NetworkLayer,
  RPCType,
  UniverseChainId,
  UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/events'
import { zora } from 'wagmi/chains'

export const ZORA_CHAIN_INFO = {
  ...zora,
  id: UniverseChainId.Zora,
  sdkId: UniswapSDKChainId.ZORA,
  assetRepoNetworkName: 'zora',
  backendChain: {
    chain: BackendChainId.Zora as GqlChainId,
    backendSupported: true,
    isSecondaryChain: false,
    nativeTokenBackendAddress: undefined,
  },
  // OP Stack：约 2s 出块、主网槽 12s → 与 Base/Optimism 等同档
  blockPerMainnetEpochForChainId: 6,
  blockWaitMsBeforeWarning: 600000,
  bridge: 'https://bridge.zora.energy/',
  docs: 'https://docs.zora.co/',
  elementName: ElementName.ChainZora,
  explorer: {
    name: 'Zora Explorer',
    url: 'https://explorer.zora.energy/',
  },
  helpCenterUrl: undefined,
  infoLink: 'https://app.uniswap.org/explore/tokens/zora',
  infuraPrefix: undefined,
  interfaceName: 'zora',
  label: 'Zora Network',
  logo: ZORA_LOGO,
  networkLayer: NetworkLayer.L2,
  nativeCurrency: {
    name: 'Zora ETH',
    symbol: 'ETH',
    decimals: 18,
    address: DEFAULT_NATIVE_ADDRESS,
    logo: ETH_LOGO,
  },
  pendingTransactionsRetryOptions: undefined,
  rpcUrls: {
    [RPCType.Public]: { http: [getQuicknodeEndpointUrl(UniverseChainId.Zora)] },
    [RPCType.Default]: { http: ['https://rpc.zora.energy/'] },
    [RPCType.Interface]: { http: ['https://rpc.zora.energy/'] },
  },
  spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC_ZORA, 10_000e6),
  stablecoins: [USDC_ZORA],
  statusPage: undefined,
  supportsInterfaceClientSideRouting: false,
  supportsGasEstimates: true,
  supportsV4: true,
  urlParam: 'zora',
  wrappedNativeCurrency: {
    name: 'Wrapped Ether',
    symbol: 'WETH',
    decimals: 18,
    address: '0x4200000000000000000000000000000000000006',
  },
} as const satisfies UniverseChainInfo
