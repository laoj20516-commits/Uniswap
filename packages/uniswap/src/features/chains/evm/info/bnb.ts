// eslint-disable-next-line @typescript-eslint/no-restricted-imports
import { CurrencyAmount, ChainId as UniswapSDKChainId } from '@uniswap/sdk-core'
import { BNB_LOGO } from 'ui/src/assets'
import { USDC_BNB } from 'uniswap/src/constants/tokens'
import { Chain as BackendChainId } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { getQuicknodeEndpointUrl } from 'uniswap/src/features/chains/evm/rpc'
import {
  GqlChainId,
  NetworkLayer,
  RPCType,
  UniverseChainId,
  UniverseChainInfo,
} from 'uniswap/src/features/chains/types'
import { ElementName } from 'uniswap/src/features/telemetry/events'
import { bsc } from 'wagmi/chains'

export const BNB_CHAIN_INFO = {
  ...bsc,
  sdkId: UniswapSDKChainId.BNB,
  assetRepoNetworkName: 'smartchain',
  backendChain: {
    chain: BackendChainId.Bnb as GqlChainId,
    backendSupported: true,
    isSecondaryChain: false,
    nativeTokenBackendAddress: undefined,
  },
  blockPerMainnetEpochForChainId: 4,
  blockWaitMsBeforeWarning: 600000,
  bridge: 'https://cbridge.celer.network/1/56',
  docs: 'https://docs.bnbchain.org/',
  elementName: ElementName.ChainBNB,
  explorer: {
    name: 'BscScan',
    url: 'https://bscscan.com/',
  },
  helpCenterUrl: undefined,
  id: UniverseChainId.Bnb,
  infoLink: 'https://app.uniswap.org/explore/tokens/bnb',
  infuraPrefix: undefined,
  interfaceName: 'bnb',
  label: 'BNB Chain',
  logo: BNB_LOGO,
  name: 'BNB Smart Chain Mainnet',
  nativeCurrency: {
    name: 'Binance Coin',
    symbol: 'BNB',
    decimals: 18,
    address: '0xb8c77482e45f1f44de1745f52c74426c631bdd52',
    logo: BNB_LOGO,
  },
  networkLayer: NetworkLayer.L1,
  pendingTransactionsRetryOptions: undefined,
  rpcUrls: ((): UniverseChainInfo['rpcUrls'] => {
    // 优先使用 REACT_APP_BSC_RPC（如 NodeReal），避免 QuickNode BSC 子域名 SSL 故障
    const bscRpc =
      typeof process !== 'undefined' && (process.env?.REACT_APP_BSC_RPC || process.env?.BSC_RPC)
    const primaryRpc = bscRpc || getQuicknodeEndpointUrl(UniverseChainId.Bnb)
    return {
      [RPCType.Public]: { http: [primaryRpc] },
      [RPCType.Default]: { http: ['https://bsc-dataseed1.bnbchain.org'] },
      [RPCType.Interface]: { http: [primaryRpc] },
    }
  })(),
  spotPriceStablecoinAmount: CurrencyAmount.fromRawAmount(USDC_BNB, 100e18),
  stablecoins: [USDC_BNB],
  statusPage: undefined,
  supportsInterfaceClientSideRouting: true,
  supportsGasEstimates: true,
  supportsV4: true,
  feeOnTransferDetectorAddress: '0x331f6D0AAB4A1F039f0d75A613a7F1593DbDE1BB',
  urlParam: 'bnb',
  wrappedNativeCurrency: {
    name: 'Wrapped BNB',
    symbol: 'WBNB',
    decimals: 18,
    address: '0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c',
  },
} as const satisfies UniverseChainInfo
